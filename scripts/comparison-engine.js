/**
 * OceaneeringDataVisualisation - 3D Comparison & Degradation Analysis Engine
 * Calculates Cloud-to-Cloud Euclidean surface deviation using an accelerated spatial hash grid,
 * generates heatmaps, and calculates asset integrity & maintenance metrics.
 */

class ComparisonEngine {
    /**
     * Compares two point clouds (Scan A: Baseline vs Scan B: Rescan).
     * @param {Object} cloudA - Baseline scan object ({ positions, name, date, metadata })
     * @param {Object} cloudB - Rescan comparison object ({ positions, name, date, metadata })
     * @param {Object} options - Options { toleranceNominal: 0.002, toleranceCritical: 0.010 }
     */
    static compareClouds(cloudA, cloudB, options = {}) {
        const startTime = performance.now();
        const posA = cloudA.positions;
        const posB = cloudB.positions;

        const countA = posA.length / 3;
        const countB = posB.length / 3;

        // Tolerances in meters (default 2mm nominal, 10mm critical)
        const tolNominal = options.toleranceNominal !== undefined ? options.toleranceNominal : 0.002;
        const tolModerate = options.toleranceModerate !== undefined ? options.toleranceModerate : 0.006;
        const tolCritical = options.toleranceCritical !== undefined ? options.toleranceCritical : 0.010;

        // 1. Build spatial grid index on Baseline Cloud A
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < posA.length; i += 3) {
            const x = posA[i], y = posA[i + 1], z = posA[i + 2];
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }

        const diag = Math.sqrt((maxX - minX) ** 2 + (maxY - minY) ** 2 + (maxZ - minZ) ** 2) || 1.0;
        // Optimal cell size for subsea piping LiDAR
        const cellSize = Math.max(diag / 60, 0.008);
        const invCell = 1.0 / cellSize;

        const grid = new Map();
        function cellKey(cx, cy, cz) {
            return `${cx},${cy},${cz}`;
        }

        for (let i = 0; i < countA; i++) {
            const idx = i * 3;
            const cx = Math.floor((posA[idx] - minX) * invCell);
            const cy = Math.floor((posA[idx + 1] - minY) * invCell);
            const cz = Math.floor((posA[idx + 2] - minZ) * invCell);
            const key = cellKey(cx, cy, cz);
            let cell = grid.get(key);
            if (!cell) {
                cell = [];
                grid.set(key, cell);
            }
            cell.push(idx);
        }

        // 2. Query nearest neighbor in Baseline Cloud A for every point in Rescan Cloud B
        const deviations = new Float32Array(countB);
        const heatmapColors = new Float32Array(countB * 3);

        let maxDev = 0;
        let minDev = Infinity;
        let sumDev = 0;
        let countNominal = 0;
        let countMinor = 0;
        let countModerate = 0;
        let countCritical = 0;

        for (let i = 0; i < countB; i++) {
            const bIdx = i * 3;
            const bx = posB[bIdx], by = posB[bIdx + 1], bz = posB[bIdx + 2];
            const cx = Math.floor((bx - minX) * invCell);
            const cy = Math.floor((by - minY) * invCell);
            const cz = Math.floor((bz - minZ) * invCell);

            let minDistSq = Infinity;

            // Search 3x3x3 neighboring cells
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dz = -1; dz <= 1; dz++) {
                        const cell = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
                        if (cell) {
                            for (let k = 0; k < cell.length; k++) {
                                const aIdx = cell[k];
                                const distSq =
                                    (bx - posA[aIdx]) ** 2 +
                                    (by - posA[aIdx + 1]) ** 2 +
                                    (bz - posA[aIdx + 2]) ** 2;
                                if (distSq < minDistSq) {
                                    minDistSq = distSq;
                                }
                            }
                        }
                    }
                }
            }

            const dist = Math.sqrt(minDistSq === Infinity ? 0 : minDistSq);
            deviations[i] = dist;

            if (dist > maxDev) maxDev = dist;
            if (dist < minDev) minDev = dist;
            sumDev += dist;

            // Categorize degradation severity
            if (dist <= tolNominal) {
                countNominal++;
            } else if (dist <= tolModerate) {
                countMinor++;
            } else if (dist <= tolCritical) {
                countModerate++;
            } else {
                countCritical++;
            }

            // Generate Heatmap Color RGB for this point:
            // 0 - 2mm: Blue/Green (Nominal)
            // 2 - 6mm: Yellow
            // 6 - 10mm: Orange
            // > 10mm: Bright Red (Critical Alert)
            const rgb = this.getHeatmapColor(dist, tolNominal, tolModerate, tolCritical);
            heatmapColors[bIdx] = rgb[0];
            heatmapColors[bIdx + 1] = rgb[1];
            heatmapColors[bIdx + 2] = rgb[2];
        }

        const meanDev = sumDev / (countB || 1);

        // Compute Standard Deviation
        let sumVariance = 0;
        for (let i = 0; i < countB; i++) {
            sumVariance += (deviations[i] - meanDev) ** 2;
        }
        const stdDev = Math.sqrt(sumVariance / (countB || 1));

        // Time delta between scans
        const dateA = cloudA.date || cloudA.metadata?.creationDateTime || "2021-06-15";
        const dateB = cloudB.date || cloudB.metadata?.creationDateTime || "2024-10-18";
        const timeDeltaYears = this.calculateYearDelta(dateA, dateB);

        // Annualized corrosion/wear rate (mm / year)
        const meanDevMm = meanDev * 1000;
        const maxDevMm = maxDev * 1000;
        const annualRateMmPerYear = timeDeltaYears > 0 ? (maxDevMm / timeDeltaYears) : maxDevMm;

        // Maintenance urgency decision
        let integrityStatus = "NOMINAL";
        let integrityColor = "#00DF3C";
        let recommendation = "Asset surface intact. Continue standard 2-5 year rescan schedule.";

        const criticalRatio = countCritical / (countB || 1);
        const moderateRatio = countModerate / (countB || 1);

        if (maxDevMm > 12.0 || criticalRatio > 0.05) {
            integrityStatus = "URGENT ACTION REQUIRED";
            integrityColor = "#FF1744";
            recommendation = "Severe localized material loss detected (>10mm). Trigger offshore repair, ultrasonic wall gauging, and cathodic protection replacement.";
        } else if (maxDevMm > 7.0 || moderateRatio > 0.15) {
            integrityStatus = "SCHEDULE MAINTENANCE";
            integrityColor = "#FF9100";
            recommendation = "Moderate corrosion / wall thinning observed. Schedule remedial blasting/coating and reinspect within 12 months.";
        } else if (maxDevMm > 3.0) {
            integrityStatus = "MONITOR";
            integrityColor = "#FFD600";
            recommendation = "Minor surface degradation within permissible limits. Flag for visual ROV inspection on next survey.";
        }

        const computationTimeMs = (performance.now() - startTime).toFixed(1);

        return {
            cloudA: { name: cloudA.name, date: dateA, pointCount: countA },
            cloudB: { name: cloudB.name, date: dateB, pointCount: countB },
            timeDeltaYears: Number(timeDeltaYears.toFixed(1)),
            deviations: deviations,
            heatmapColors: heatmapColors,
            metrics: {
                maxDeviationMm: Number(maxDevMm.toFixed(2)),
                minDeviationMm: Number((minDev * 1000).toFixed(2)),
                meanDeviationMm: Number(meanDevMm.toFixed(2)),
                stdDevMm: Number((stdDev * 1000).toFixed(2)),
                annualCorrosionRateMmPerYear: Number(annualRateMmPerYear.toFixed(2)),
                percentNominal: Number(((countNominal / countB) * 100).toFixed(1)),
                percentMinor: Number(((countMinor / countB) * 100).toFixed(1)),
                percentModerate: Number(((countModerate / countB) * 100).toFixed(1)),
                percentCritical: Number(((countCritical / countB) * 100).toFixed(1)),
                integrityStatus: integrityStatus,
                integrityColor: integrityColor,
                recommendation: recommendation,
                computationTimeMs: computationTimeMs
            }
        };
    }

    /**
     * Map deviation distance to standard engineering heatmap RGB color.
     */
    static getHeatmapColor(dist, tNom, tMod, tCrit) {
        if (dist <= tNom) {
            // Blue/Cyan to Green
            const f = dist / Math.max(tNom, 0.0001);
            return [0.0, 0.58 + 0.3 * f, 0.79 - 0.55 * f]; // Oceaneering blue to green
        } else if (dist <= tMod) {
            // Green to Yellow
            const f = (dist - tNom) / Math.max(tMod - tNom, 0.0001);
            return [f, 0.88, 0.24 * (1 - f)];
        } else if (dist <= tCrit) {
            // Yellow to Orange
            const f = (dist - tMod) / Math.max(tCrit - tMod, 0.0001);
            return [1.0, 0.84 - 0.35 * f, 0.0];
        } else {
            // Orange to Deep Alert Red
            const f = Math.min((dist - tCrit) / Math.max(tCrit * 0.5, 0.001), 1.0);
            return [1.0, 0.49 * (1 - f), 0.1 * (1 - f)];
        }
    }

    /**
     * Calculates time delta in decimal years between two ISO date strings.
     */
    static calculateYearDelta(dateStrA, dateStrB) {
        try {
            const dA = new Date(dateStrA);
            const dB = new Date(dateStrB);
            if (isNaN(dA.getTime()) || isNaN(dB.getTime())) return 3.3;
            const diffMs = Math.abs(dB.getTime() - dA.getTime());
            return diffMs / (1000 * 60 * 60 * 24 * 365.25);
        } catch (e) {
            return 3.3;
        }
    }
}

if (typeof window !== "undefined") {
    window.ComparisonEngine = ComparisonEngine;
}
if (typeof module !== "undefined" && module.exports) {
    module.exports = ComparisonEngine;
}
