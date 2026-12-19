'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { Grid, Line, OrbitControls } from '@react-three/drei';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, Layers, Radio, RotateCcw } from 'lucide-react';
import { buildingFragmentShader, buildingVertexShader } from './buildingShaders';
import type {
    BlastImpact,
    DependencyEdge,
    ModuleNode,
    TopographyGraph,
} from '@/types/topography';

/**
 * Traverse reverse AST imports via BFS to calculate downstream blast radius
 * when an exported interface in `targetId` changes.
 */
export function computeBlastRadius(
    targetId: string,
    edges: DependencyEdge[],
    maxHops = 5
): Map<string, BlastImpact> {
    const reverseAdj = new Map<string, string[]>();
    for (const edge of edges) {
        if (!reverseAdj.has(edge.target)) reverseAdj.set(edge.target, []);
        reverseAdj.get(edge.target)!.push(edge.source);
    }

    const impactMap = new Map<string, BlastImpact>([[targetId, { hop: 0, intensity: 1.0 }]]);
    const queue: Array<{ id: string; hop: number }> = [{ id: targetId, hop: 0 }];

    while (queue.length > 0) {
        const { id, hop } = queue.shift()!;
        if (hop >= maxHops) continue;

        for (const dependentId of reverseAdj.get(id) || []) {
            if (!impactMap.has(dependentId)) {
                const nextHop = hop + 1;
                const intensity = Number(Math.max(0.2, 1.0 - nextHop * 0.2).toFixed(2));
                impactMap.set(dependentId, { hop: nextHop, intensity });
                queue.push({ id: dependentId, hop: nextHop });
            }
        }
    }

    return impactMap;
}

interface BuildingMeshProps {
    node: ModuleNode;
    maxComplexity: number;
    blastIntensity: number;
    epicenterPos: readonly [number, number, number];
    waveStartRef: React.MutableRefObject<number>;
    isHovered: boolean;
    onHover: (node: ModuleNode | null) => void;
    onSelect: (node: ModuleNode) => void;
}

function BuildingMesh({
    node,
    maxComplexity,
    blastIntensity,
    epicenterPos,
    waveStartRef,
    isHovered,
    onHover,
    onSelect,
}: BuildingMeshProps) {
    const materialRef = useRef<THREE.ShaderMaterial>(null);

    const uniforms = useMemo(
        () => ({
            uTime: { value: 0 },
            uComplexityNorm: { value: Math.min(1, node.cyclomaticComplexity / maxComplexity) },
            uCoverageNorm: { value: Math.min(1, node.coveragePct / 100) },
            uHasCursor: { value: node.activeDeveloper ? 1.0 : 0.0 },
            uHasTestFailure: { value: node.hasTestFailure ? 1.0 : 0.0 },
            uBlastIntensity: { value: 0 },
            uBlastWaveRadius: { value: 0 },
            uEpicenterPos: { value: new THREE.Vector3() },
            uIsHovered: { value: 0 },
        }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [node.id]
    );

    useFrame(({ clock }) => {
        const mat = materialRef.current;
        if (!mat) return;

        const now = clock.getElapsedTime();
        const waveElapsed = (now - waveStartRef.current) % 3.2;

        mat.uniforms.uTime.value = now;
        mat.uniforms.uComplexityNorm.value = Math.min(1, node.cyclomaticComplexity / maxComplexity);
        mat.uniforms.uCoverageNorm.value = Math.min(1, node.coveragePct / 100);
        mat.uniforms.uHasCursor.value = node.activeDeveloper ? 1.0 : 0.0;
        mat.uniforms.uHasTestFailure.value = node.hasTestFailure ? 1.0 : 0.0;
        mat.uniforms.uBlastIntensity.value = blastIntensity;
        mat.uniforms.uBlastWaveRadius.value = waveElapsed * 18.0;
        mat.uniforms.uEpicenterPos.value.set(
            epicenterPos[0],
            epicenterPos[1],
            epicenterPos[2]
        );
        mat.uniforms.uIsHovered.value = isHovered ? 1.0 : 0.0;
    });

    return (
        <mesh
      position= { [node.position.x, node.position.y, node.position.z]}
    onPointerOver = {(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
        onHover(node);
    }
}
onPointerOut = {() => {
    document.body.style.cursor = 'auto';
    onHover(null);
}}
onClick = {(e) => {
    e.stopPropagation();
    onSelect(node);
}}
    >
    <boxGeometry args={ [node.footprint, node.elevation, node.footprint] } />
        < shaderMaterial
ref = { materialRef }
vertexShader = { buildingVertexShader }
fragmentShader = { buildingFragmentShader }
uniforms = { uniforms }
    />
    </mesh>
  );
}

function DependencyConduits({
    nodes,
    edges,
    blastImpacts,
}: {
    nodes: ModuleNode[];
    edges: DependencyEdge[];
    blastImpacts: Map<string, BlastImpact>;
}) {
    const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

    const curves = useMemo(() => {
        return edges
            .map((edge) => {
                const src = nodeMap.get(edge.source);
                const tgt = nodeMap.get(edge.target);
                if (!src || !tgt) return null;

                const start = new THREE.Vector3(src.position.x, src.elevation + 0.25, src.position.z);
                const end = new THREE.Vector3(tgt.position.x, tgt.elevation + 0.25, tgt.position.z);
                const mid = start.clone().lerp(end, 0.5);
                mid.y += Math.max(2.2, start.distanceTo(end) * 0.16);

                const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
                const isHot = blastImpacts.has(edge.source) && blastImpacts.has(edge.target);

                return {
                    key: `${edge.source}->${edge.target}`,
                    points: curve.getPoints(16),
                    isHot,
                };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);
    }, [edges, nodeMap, blastImpacts]);

    return (
        <>
        {
            curves.map((c) => (
                <Line
          key= { c.key }
          points = { c.points }
          color = { c.isHot ? '#f43f5e' : '#38bdf8' }
          lineWidth = { c.isHot ? 2.2 : 1 }
          transparent
          opacity = { c.isHot ? 0.85 : 0.22 }
                />
      ))
        }
        </>
    );
}

export default function CodebaseTopography3D() {
    const [hoveredNode, setHoveredNode] = useState<ModuleNode | null>(null);
    const [blastOrigin, setBlastOrigin] = useState<ModuleNode | null>(null);
    const [blastImpacts, setBlastImpacts] = useState<Map<string, BlastImpact>>(new Map());
    const epicenterPos = useMemo<readonly [number, number, number]>(
        () => (blastOrigin ? [blastOrigin.position.x, 0, blastOrigin.position.z] : [0, 0, 0]),
        [blastOrigin]
    );
    const waveStartRef = useRef(0);

    const { data: staticGraph, isLoading, error } = useQuery<TopographyGraph>({
        queryKey: ['codebase-topography'],
        queryFn: async () => {
            const res = await fetch('/api/topography');
            if (!res.ok) throw new Error(`Topography API returned ${res.status}`);
            return res.json();
        },
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const { data: liveTelemetry } = useQuery<{
        cursors?: Record<string, string>;
        failedModules?: string[];
    }>({
        queryKey: ['codebase-topography-telemetry'],
        queryFn: async () => {
            const res = await fetch('/api/topography/telemetry');
            if (!res.ok) return {};
            return res.json();
        },
        enabled: Boolean(staticGraph),
        refetchInterval: 15000,
    });

    const graph = useMemo<TopographyGraph | undefined>(() => {
        if (!staticGraph) return undefined;
        if (!liveTelemetry?.failedModules && !liveTelemetry?.cursors) {
            return staticGraph;
        }
        const failedSet = new Set(liveTelemetry.failedModules ?? []);
        const cursorByModule = new Map<string, string>();
        for (const [devName, modulePath] of Object.entries(liveTelemetry.cursors ?? {})) {
            cursorByModule.set(modulePath, devName);
        }
        return {
            ...staticGraph,
            nodes: staticGraph.nodes.map((node) => ({
                ...node,
                hasTestFailure: failedSet.has(node.id) || node.hasTestFailure,
                activeDeveloper: cursorByModule.get(node.id) ?? node.activeDeveloper,
            })),
        };
    }, [staticGraph, liveTelemetry]);

    const handleSelectNode = useCallback(
        (node: ModuleNode) => {
            if (!graph) return;
            if (blastOrigin?.id === node.id) {
                setBlastOrigin(null);
                setBlastImpacts(new Map());
                return;
            }
            const impacts = computeBlastRadius(node.id, graph.edges);
            setBlastOrigin(node);
            setBlastImpacts(impacts);
            waveStartRef.current = performance.now() * 0.001;
        },
        [graph, blastOrigin]
    );

    const maxComplexity = useMemo(() => {
        if (!graph?.nodes.length) return 10;
        return Math.max(10, ...graph.nodes.map((n) => n.cyclomaticComplexity));
    }, [graph]);

    const impactedCount = Math.max(0, blastImpacts.size - 1);

    if (isLoading) {
        return (
            <div className= "flex h-[680px] w-full items-center justify-center rounded-xl border border-slate-800 bg-slate-950 text-cyan-400" >
            Compiling AST dependency topography & amp; WebGL shaders...
        </div>
    );
    }

    if (error || !graph) {
        return (
            <div className= "rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-300" >
            Failed to load 3D codebase topography: { (error as Error)?.message }
        </div>
    );
    }

    return (
        <div className= "relative h-[680px] w-full overflow-hidden rounded-xl border border-slate-800 bg-[#060a12] select-none" >
        <Canvas camera={ { position: [34, 30, 40], fov: 46 } }>
            <color attach="background" args = { ['#060a12']} />
                <fog attach="fog" args = { ['#060a12', 45, 165]} />

                    <Grid
          args={ [140, 140] }
    cellSize = { 2}
    cellThickness = { 0.6}
    cellColor = "#0f172a"
    sectionSize = { 10}
    sectionThickness = { 1}
    sectionColor = "#1e293b"
    fadeDistance = { 110}
        />

        <OrbitControls
          enableDamping
    dampingFactor = { 0.06}
    maxPolarAngle = { Math.PI / 2.08 }
    minDistance = { 8}
    maxDistance = { 120}
        />

    {
        graph.nodes.map((node) => (
            <BuildingMesh
            key= { node.id }
            node = { node }
            maxComplexity = { maxComplexity }
            blastIntensity = { blastImpacts.get(node.id)?.intensity ?? 0 }
            epicenterPos = { epicenterPos }
            waveStartRef = { waveStartRef }
            isHovered = { hoveredNode?.id === node.id}
    onHover = { setHoveredNode }
    onSelect = { handleSelectNode }
        />
        ))
}

<DependencyConduits
          nodes={ graph.nodes }
edges = { graph.edges }
blastImpacts = { blastImpacts }
    />
    </Canvas>

{/* Top-Left Architectural Telemetry Legend */ }
<div className="pointer-events-none absolute top-4 left-4 max-w-xs space-y-2 rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 text-xs text-slate-200 backdrop-blur" >
    <div className="flex items-center gap-2 font-semibold text-cyan-400" >
        <Layers className="h-4 w-4" />
            <span>CodePulse 3D Topography </span>
                </div>
                < div className = "grid grid-cols-3 gap-2 rounded bg-slate-900/90 p-2 text-center font-mono text-[11px]" >
                    <div>
                    <div className="text-slate-400" > Modules </div>
                        < div className = "text-slate-100" > { graph.stats.totalModules } </div>
                            </div>
                            < div >
                            <div className="text-slate-400" > Edges </div>
                                < div className = "text-slate-100" > { graph.stats.totalEdges } </div>
                                    </div>
                                    < div >
                                    <div className="text-slate-400" > Avg CC </div>
                                        < div className = "text-amber-300" > { graph.stats.avgComplexity } </div>
                                            </div>
                                            </div>
                                            < div className = "space-y-1 text-[11px] text-slate-400" >
                                                <div>• Elevation: Cyclomatic Complexity + Git Churn </div>
                                                    <div>• Footprint: Lines of Code(LOC) </div>
                                                        < div className = "flex items-center gap-3 pt-1 text-slate-200" >
                                                            <span className="inline-flex items-center gap-1" >
                                                                <Radio className="h-3 w-3 text-emerald-400" /> Live Cursor
                                                                    </span>
                                                                    < span className = "inline-flex items-center gap-1" >
                                                                        <AlertTriangle className="h-3 w-3 text-rose-500" /> Test Fail
                                                                            </span>
                                                                            </div>
                                                                            </div>
                                                                            </div>

{/* Top-Right Blast Radius Simulation Inspector */ }
{
    blastOrigin && (
        <div className="absolute top-4 right-4 max-w-sm rounded-lg border border-fuchsia-500/70 bg-fuchsia-950/90 p-3.5 text-xs text-fuchsia-100 backdrop-blur" >
            <div className="flex items-center justify-between gap-3" >
                <span className="flex items-center gap-1.5 font-semibold text-fuchsia-300" >
                    <Activity className="h-4 w-4" /> Interface Blast Radius
                        </span>
                        < button
    type = "button"
    onClick = {() => {
        setBlastOrigin(null);
        setBlastImpacts(new Map());
    }
}
className = "inline-flex items-center gap-1 rounded bg-fuchsia-800/80 px-2 py-0.5 text-[11px] text-white hover:bg-fuchsia-700"
    >
    <RotateCcw className="h-3 w-3" /> Reset
        </button>
        </div>
        < div className = "mt-1.5 truncate font-mono text-[11px] text-fuchsia-200" >
            { blastOrigin.id }
            </div>
            < div className = "mt-1 text-fuchsia-100" >
                Downstream Dependent Nodes Affected: <strong>{ impactedCount } </strong>
                    </div>
{
    blastOrigin.exports.length > 0 && (
        <div className="mt-1 truncate text-[11px] text-fuchsia-300" >
            Exports: { blastOrigin.exports.join(', ') }
    </div>
          )
}
</div>
      )}

{/* Bottom-Left Hovered Module HUD */ }
{
    hoveredNode && (
        <div className="pointer-events-none absolute bottom-4 left-4 min-w-[270px] rounded-lg border border-cyan-500/50 bg-slate-950/95 p-3.5 text-xs text-slate-100 backdrop-blur" >
            <div className="font-mono font-semibold text-cyan-300" > { hoveredNode.id } </div>
                < div className = "mt-0.5 text-[11px] text-slate-400" > District: { hoveredNode.district } </div>
                    < div className = "mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-slate-300" >
                        <span>Lines of Code: </span>
                            < span className = "text-right font-mono" > { hoveredNode.loc } </span>
                                < span > Cyclomatic Complexity: </span>
                                    < span className = "text-right font-mono" > { hoveredNode.cyclomaticComplexity } </span>
                                        < span > 90d Git Churn: </span>
                                            < span className = "text-right font-mono" > { hoveredNode.churn } commits </span>
                                                < span > Test Coverage: </span>
                                                    < span className = "text-right font-mono" > { hoveredNode.coveragePct } % </span>
    {
        hoveredNode.activeDeveloper && (
            <>
            <span className="text-emerald-400" > Active Cursor: </span>
                < span className = "text-right font-mono text-emerald-300" >
                    { hoveredNode.activeDeveloper }
                    </span>
                    </>
            )
    }
    </div>
        </div>
      )
}
</div>
  );
}