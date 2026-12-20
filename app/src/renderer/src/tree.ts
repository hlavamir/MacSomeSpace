import type { RawNode } from '../../shared/types'

/** An item in the scanned tree, as the UI uses it. */
export interface Node {
  id: number
  name: string
  /** Absolute path; for a "rest" node, its folder's path plus a marker. */
  path: string
  size: number
  kind: 'dir' | 'file' | 'rest'
  files: number
  dirs: number
  children: Node[]
  parent: Node | null
  depth: number
}

export interface Tree {
  root: Node
  byPath: Map<string, Node>
}

export function joinPath(parent: string, name: string): string {
  return parent.endsWith('/') ? parent + name : `${parent}/${name}`
}

export function buildTree(raw: RawNode, rootPath: string): Tree {
  let nextId = 1
  const byPath = new Map<string, Node>()
  const make = (r: RawNode, parent: Node | null, path: string): Node => {
    const n: Node = {
      id: nextId++,
      name: parent ? r.name : rootPath,
      path,
      size: r.size,
      kind: r.kind,
      files: r.files,
      dirs: r.dirs,
      children: [],
      parent,
      depth: parent ? parent.depth + 1 : 0
    }
    if (n.kind !== 'rest') byPath.set(path, n)
    return n
  }
  const root = make(raw, null, rootPath)
  // Iterative, so very deep folder trees can't overflow the stack.
  const stack: Array<[RawNode, Node]> = [[raw, root]]
  while (stack.length) {
    const [r, n] = stack.pop()!
    for (const rc of r.children ?? []) {
      const childPath = rc.kind === 'rest' ? `${n.path}\u0000rest` : joinPath(n.path, rc.name)
      const c = make(rc, n, childPath)
      n.children.push(c)
      if (rc.children?.length) stack.push([rc, c])
    }
  }
  return { root, byPath }
}

/** Remove a node after it was moved to the Trash, and shrink its ancestors. */
export function removeNode(tree: Tree, node: Node): void {
  const parent = node.parent
  if (!parent) return
  parent.children = parent.children.filter((c) => c !== node)
  const dirs = node.kind === 'dir' ? node.dirs + 1 : 0
  for (let a: Node | null = parent; a; a = a.parent) {
    a.size -= node.size
    a.files -= node.files
    a.dirs -= dirs
  }
  const stack = [node]
  while (stack.length) {
    const n = stack.pop()!
    tree.byPath.delete(n.path)
    stack.push(...n.children)
  }
}

export function isAncestor(a: Node, b: Node): boolean {
  for (let n: Node | null = b; n; n = n.parent) if (n === a) return true
  return false
}

export function ancestors(node: Node): Node[] {
  const out: Node[] = []
  for (let n: Node | null = node; n; n = n.parent) out.unshift(n)
  return out
}

/** Find the node for a path, or its nearest ancestor still in the tree. */
export function resolvePath(tree: Tree, path: string | null): Node {
  if (!path) return tree.root
  let p = path
  while (p.length > tree.root.path.length) {
    const n = tree.byPath.get(p)
    if (n) return n
    p = p.slice(0, p.lastIndexOf('/')) || '/'
  }
  return tree.root
}

const UNITS = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB']

/** Decimal units, like Finder. */
export function formatBytes(n: number): string {
  if (n < 1000) return `${n} bytes`
  let i = 0
  let v = n
  while (v >= 1000 && i < UNITS.length - 1) {
    v /= 1000
    i++
  }
  return `${v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0)} ${UNITS[i]}`
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-US')
}

export function percent(part: number, whole: number): string {
  if (whole <= 0) return '0%'
  const p = (part / whole) * 100
  return p >= 10 || p === 0 ? `${Math.round(p)}%` : `${p.toFixed(1)}%`
}

export type SortKey = 'size' | 'name'

export function sortedChildren(node: Node, key: SortKey): Node[] {
  const list = node.children.slice()
  if (key === 'name') {
    list.sort((a, b) => {
      if (a.kind === 'rest') return 1
      if (b.kind === 'rest') return -1
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    })
  } else {
    list.sort((a, b) => b.size - a.size)
  }
  return list
}
