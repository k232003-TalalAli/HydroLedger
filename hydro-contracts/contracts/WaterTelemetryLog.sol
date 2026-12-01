// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IWaterQuotaRegistry {
    function reporterSector(address) external view returns (bytes32);
    function owner() external view returns (address);
}

/// @title WaterTelemetryLog
/// @notice Average windows (`SnapshotRecorded`) plus point samples (`ReadingRecorded`) for graphs.
///         Not connected to valve logic.
contract WaterTelemetryLog {
    event SnapshotRecorded(
        bytes32 indexed sectorId,
        uint256 upstreamFlowRate,
        uint256 downstreamFlowRate,
        uint256 deltaQ,
        uint256 dailyVolumeUsed,
        uint256 timestamp
    );

    /// @notice Instant sample (window last tick, or first sample when a node joins a live chain).
    event ReadingRecorded(
        bytes32 indexed sectorId,
        uint256 upstreamFlowRate,
        uint256 downstreamFlowRate,
        uint256 deltaQ,
        uint256 dailyVolumeUsed,
        uint256 timestamp
    );

    struct Snapshot {
        uint256 upstreamFlowRate;
        uint256 downstreamFlowRate;
        uint256 deltaQ;
        uint256 dailyVolumeUsed;
        uint256 timestamp;
    }

    IWaterQuotaRegistry public immutable registry;
    uint256 public minIntervalSeconds;

    mapping(bytes32 => Snapshot) public latestSnapshot;
    mapping(bytes32 => uint256) public snapshotCount;
    mapping(bytes32 => uint256) public readingCount;
    /// @dev block.timestamp of last successful average snapshot (TooSoon between windows).
    mapping(bytes32 => uint256) public lastWriteAt;

    error ZeroRegistry();
    error NotSectorReporter();
    error TooSoon();
    error FlowOutOfRange();
    error NotRegistryOwner();

    /// @param minIntervalSeconds_ Deploy default is 100, just under a 2-minute aggregator window.
    constructor(address registry_, uint256 minIntervalSeconds_) {
        if (registry_ == address(0)) revert ZeroRegistry();
        registry = IWaterQuotaRegistry(registry_);
        minIntervalSeconds = minIntervalSeconds_;
    }

    /// @notice Store a window average. History of averages is SnapshotRecorded events.
    function recordSnapshot(
        bytes32 sectorId,
        uint256 upstreamFlowRate,
        uint256 downstreamFlowRate,
        uint256 deltaQ,
        uint256 dailyVolumeUsed
    ) external {
        _requireReporter(sectorId);
        if (block.timestamp < lastWriteAt[sectorId] + minIntervalSeconds) revert TooSoon();
        _requireFlows(upstreamFlowRate, downstreamFlowRate, deltaQ);

        lastWriteAt[sectorId] = block.timestamp;
        latestSnapshot[sectorId] = Snapshot({
            upstreamFlowRate: upstreamFlowRate,
            downstreamFlowRate: downstreamFlowRate,
            deltaQ: deltaQ,
            dailyVolumeUsed: dailyVolumeUsed,
            timestamp: block.timestamp
        });
        snapshotCount[sectorId] += 1;
        emit SnapshotRecorded(
            sectorId,
            upstreamFlowRate,
            downstreamFlowRate,
            deltaQ,
            dailyVolumeUsed,
            block.timestamp
        );
    }

    /// @notice Point sample for graphs. No TooSoon — caller rate-limits (one per window / on go-live).
    /// @param sampleTs Unix seconds of the sample (reporter clock); used as the graph x-axis.
    function recordReading(
        bytes32 sectorId,
        uint256 upstreamFlowRate,
        uint256 downstreamFlowRate,
        uint256 deltaQ,
        uint256 dailyVolumeUsed,
        uint256 sampleTs
    ) external {
        _requireReporter(sectorId);
        _requireFlows(upstreamFlowRate, downstreamFlowRate, deltaQ);
        readingCount[sectorId] += 1;
        emit ReadingRecorded(
            sectorId,
            upstreamFlowRate,
            downstreamFlowRate,
            deltaQ,
            dailyVolumeUsed,
            sampleTs
        );
    }

    function setMinInterval(uint256 v) external {
        if (msg.sender != registry.owner()) revert NotRegistryOwner();
        minIntervalSeconds = v;
    }

    function _requireReporter(bytes32 sectorId) private view {
        bytes32 bound = registry.reporterSector(msg.sender);
        if (bound == bytes32(0) || bound != sectorId) revert NotSectorReporter();
    }

    function _requireFlows(uint256 up, uint256 down, uint256 dq) private pure {
        if (up > 50000 || down > 50000 || dq > 50000) revert FlowOutOfRange();
    }
}
