export interface SpatialEntity {
  id: string;
  x: number;
  y: number;
  z?: number;
  priority?: number;
}

export interface InterestCullOptions {
  radius: number;
  maxEntities?: number;
}

export class SpatialInterestCuller {
  cull(
    listener: SpatialEntity,
    entities: SpatialEntity[],
    options: InterestCullOptions,
  ): SpatialEntity[] {
    if (options.radius <= 0) {
      throw new Error('radius must be positive');
    }

    const radiusSq = options.radius * options.radius;
    const lx = listener.x;
    const ly = listener.y;
    const lz = listener.z ?? 0;

    const within = entities
      .filter((e) => e.id !== listener.id)
      .map((entity) => {
        const dx = entity.x - lx;
        const dy = entity.y - ly;
        const dz = (entity.z ?? 0) - lz;
        const distSq = dx * dx + dy * dy + dz * dz;
        return { entity, distSq };
      })
      .filter((item) => item.distSq <= radiusSq)
      .sort((a, b) => {
        const pDiff = (b.entity.priority ?? 0) - (a.entity.priority ?? 0);
        if (pDiff !== 0) return pDiff;
        return a.distSq - b.distSq;
      })
      .map((item) => item.entity);

    if (options.maxEntities !== undefined && options.maxEntities >= 0) {
      return within.slice(0, options.maxEntities);
    }
    return within;
  }
}
