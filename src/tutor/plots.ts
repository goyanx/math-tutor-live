export function linspace(a: number, b: number, n: number): number[] {
  if (n <= 1) return [a];
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

export function particlePsi(n: number, L: number, x: number): number {
  if (x < 0 || x > L) return 0;
  return Math.sqrt(2 / L) * Math.sin((n * Math.PI * x) / L);
}

function hermite(n: number, x: number): number {
  if (n <= 0) return 1;
  if (n === 1) return 2 * x;
  let h0 = 1;
  let h1 = 2 * x;
  for (let k = 2; k <= n; k++) {
    const h2 = 2 * x * h1 - 2 * (k - 1) * h0;
    h0 = h1;
    h1 = h2;
  }
  return h1;
}

function factorial(n: number): number {
  let v = 1;
  for (let i = 2; i <= n; i++) v *= i;
  return v;
}

export function oscillatorPsi(n: number, x: number): number {
  const norm = 1 / Math.sqrt(Math.pow(2, n) * factorial(n)) * Math.pow(Math.PI, -0.25);
  return norm * hermite(n, x) * Math.exp((-x * x) / 2);
}

export function eigen2x2(a: number, b: number, c: number, d: number) {
  const tr = a + d;
  const det = a * d - b * c;
  const disc = Math.sqrt(Math.max(0, tr * tr - 4 * det));
  const l1 = (tr + disc) / 2;
  const l2 = (tr - disc) / 2;
  const vec = (lambda: number) => {
    if (Math.abs(b) > 1e-9) return normalize([b, lambda - a]);
    if (Math.abs(c) > 1e-9) return normalize([lambda - d, c]);
    return Math.abs(a - lambda) < 1e-9 ? ([1, 0] as [number, number]) : ([0, 1] as [number, number]);
  };
  return { values: [l1, l2] as [number, number], vectors: [vec(l1), vec(l2)] as [[number, number], [number, number]] };
}

function normalize(v: [number, number]): [number, number] {
  const n = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / n, v[1] / n];
}

export function evalExpr(expr: string, vars: Record<string, number>): number {
  const src = expr.replace(/\s+/g, "");
  let i = 0;
  const peek = () => src[i] ?? "";
  const eat = (ch?: string) => {
    if (ch && peek() !== ch) throw new Error(`expected ${ch}`);
    return src[i++] ?? "";
  };
  const parseExpr = (): number => {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = eat();
      const r = parseTerm();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = (): number => {
    let v = parsePower();
    while (peek() === "*" || peek() === "/") {
      const op = eat();
      const r = parsePower();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const parsePower = (): number => {
    let v = parseUnary();
    if (peek() === "^") {
      eat();
      v = v ** parsePower();
    }
    return v;
  };
  const parseUnary = (): number => {
    if (peek() === "-") {
      eat();
      return -parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    if (peek() === "(") {
      eat("(");
      const v = parseExpr();
      eat(")");
      return v;
    }
    if (/[0-9.]/.test(peek())) {
      let s = "";
      while (/[0-9.]/.test(peek())) s += eat();
      return Number(s);
    }
    if (/[A-Za-z_]/.test(peek())) {
      let name = "";
      while (/[A-Za-z0-9_]/.test(peek())) name += eat();
      if (peek() === "(") {
        eat("(");
        const arg = parseExpr();
        eat(")");
        if (name === "sin") return Math.sin(arg);
        if (name === "cos") return Math.cos(arg);
        if (name === "exp") return Math.exp(arg);
        if (name === "sqrt") return Math.sqrt(arg);
        if (name === "abs") return Math.abs(arg);
        throw new Error(`unknown function ${name}`);
      }
      if (name === "pi") return Math.PI;
      if (name in vars) return vars[name];
      throw new Error(`unknown name ${name}`);
    }
    throw new Error(`unexpected ${peek()}`);
  };
  const value = parseExpr();
  if (i !== src.length) throw new Error("trailing input");
  return value;
}
