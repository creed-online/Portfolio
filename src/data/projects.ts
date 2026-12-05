export type ProjectKind = 'project' | 'skill' | 'tool';

export interface Project {
  id: string;
  title: string;
  summary: string;
  description: string;
  tags: string[];
  links: { demo: string; github: string };
  year: number;
  kind: ProjectKind;
}

export interface EmbeddedProject extends Project {
  position: [number, number, number];
  cluster: number;
  embedding: number[];
}

export interface ClusterInfo {
  id: number;
  name: string;
  size: number;
}

export interface EmbeddedData {
  meta: {
    model: string;
    dims: number;
    method: string;
    seed: number;
    generatedAt: string;
  };
  clusters: ClusterInfo[];
  items: EmbeddedProject[];
}

const KINDS: readonly string[] = ['project', 'skill', 'tool'];

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validates parsed JSON; throws one Error listing every problem found. */
export function validateEmbeddedData(json: unknown): EmbeddedData {
  const errors: string[] = [];
  if (!isObj(json)) {
    throw new Error('Invalid embedded data: root must be an object');
  }

  const meta = json.meta;
  let dims = 0;
  if (!isObj(meta)) {
    errors.push('meta must be an object');
  } else {
    if (!isStr(meta.model)) errors.push('meta.model must be a string');
    if (!isNum(meta.dims) || meta.dims <= 0) errors.push('meta.dims must be a positive number');
    else dims = meta.dims;
    if (!isStr(meta.method)) errors.push('meta.method must be a string');
    if (!isNum(meta.seed)) errors.push('meta.seed must be a number');
    if (!isStr(meta.generatedAt)) errors.push('meta.generatedAt must be a string');
  }

  const clusterIds = new Set<number>();
  if (!Array.isArray(json.clusters)) {
    errors.push('clusters must be an array');
  } else {
    json.clusters.forEach((c: unknown, i: number) => {
      if (!isObj(c) || !isNum(c.id) || !isStr(c.name) || !isNum(c.size)) {
        errors.push(`clusters[${i}] must have numeric id, string name, numeric size`);
      } else {
        if (clusterIds.has(c.id)) errors.push(`clusters[${i}]: duplicate cluster id ${c.id}`);
        clusterIds.add(c.id);
      }
    });
  }

  const ids = new Set<string>();
  if (!Array.isArray(json.items)) {
    errors.push('items must be an array');
  } else {
    if (json.items.length === 0) errors.push('items must not be empty');
    json.items.forEach((it: unknown, i: number) => {
      const at = `items[${i}]`;
      if (!isObj(it)) {
        errors.push(`${at} must be an object`);
        return;
      }
      for (const key of ['id', 'title', 'summary', 'description'] as const) {
        if (!isStr(it[key])) errors.push(`${at}.${key} must be a string`);
      }
      if (isStr(it.id)) {
        if (ids.has(it.id)) errors.push(`${at}: duplicate id "${it.id}"`);
        ids.add(it.id);
      }
      if (!Array.isArray(it.tags) || !it.tags.every(isStr)) errors.push(`${at}.tags must be a string array`);
      if (!isObj(it.links) || !isStr(it.links.demo) || !isStr(it.links.github)) {
        errors.push(`${at}.links must have string demo and github`);
      }
      if (!isNum(it.year)) errors.push(`${at}.year must be a number`);
      if (!isStr(it.kind) || !KINDS.includes(it.kind)) errors.push(`${at}.kind must be one of ${KINDS.join(', ')}`);
      if (!Array.isArray(it.position) || it.position.length !== 3 || !it.position.every(isNum)) {
        errors.push(`${at}.position must be [x, y, z] numbers`);
      }
      if (!isNum(it.cluster) || !Number.isInteger(it.cluster)) {
        errors.push(`${at}.cluster must be an integer`);
      } else if (clusterIds.size > 0 && !clusterIds.has(it.cluster)) {
        errors.push(`${at}.cluster ${it.cluster} is not in clusters`);
      }
      if (!Array.isArray(it.embedding) || !it.embedding.every(isNum)) {
        errors.push(`${at}.embedding must be a number array`);
      } else if (dims > 0 && it.embedding.length !== dims) {
        errors.push(`${at}.embedding has length ${it.embedding.length}, expected ${dims}`);
      }
    });
  }

  if (errors.length > 0) {
    throw new Error(`Invalid embedded data:\n- ${errors.join('\n- ')}`);
  }
  return json as unknown as EmbeddedData;
}

export async function loadEmbeddedData(url: string): Promise<EmbeddedData> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status} ${res.statusText}`);
  return validateEmbeddedData(await res.json());
}
