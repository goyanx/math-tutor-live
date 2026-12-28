#!/usr/bin/env python3
"""SymPy sidecar: one JSON object per stdin line, one JSON object per stdout line.

Ops: equiv, simplify, solve, diff, integrate, ping.
"""
from __future__ import annotations

import json
import sys
from typing import Any

try:
    import sympy as sp
    from sympy.parsing.sympy_parser import (
        convert_xor,
        implicit_multiplication_application,
        parse_expr,
        standard_transformations,
    )
except Exception as exc:  # pragma: no cover - import failure path
    sys.stdout.write(json.dumps({"ok": False, "error": f"sympy unavailable: {exc}"}) + "\n")
    sys.stdout.flush()
    raise SystemExit(1)

TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)

SAFE_LOCALS = {
    "pi": sp.pi,
    "E": sp.E,
    "I": sp.I,
    "hbar": sp.Symbol("hbar", positive=True),
    "psi": sp.Function("psi"),
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "exp": sp.exp,
    "log": sp.log,
    "ln": sp.log,
    "sqrt": sp.sqrt,
    "Abs": sp.Abs,
    "oo": sp.oo,
}


def parse(expr: str) -> Any:
    text = (expr or "").strip()
    if not text:
        raise ValueError("empty expression")
    text = text.replace("^", "**")
    text = text.replace("ħ", "hbar")
    return parse_expr(text, local_dict=SAFE_LOCALS, transformations=TRANSFORMS, evaluate=True)


def handle(req: dict[str, Any]) -> dict[str, Any]:
    op = str(req.get("op") or "ping")
    if op == "ping":
        return {"ok": True, "sympy": sp.__version__}

    if op == "equiv":
        left = parse(str(req.get("left") or ""))
        right = parse(str(req.get("right") or ""))
        diff = sp.simplify(left - right)
        equal = bool(diff == 0)
        return {
            "ok": True,
            "equal": equal,
            "left": str(left),
            "right": str(right),
            "difference": str(diff),
        }

    if op == "simplify":
        expr = parse(str(req.get("expr") or ""))
        return {"ok": True, "result": str(sp.simplify(expr))}

    if op == "solve":
        expr = parse(str(req.get("expr") or ""))
        var = sp.Symbol(str(req.get("var") or "x"))
        sols = sp.solve(expr, var)
        return {"ok": True, "solutions": [str(s) for s in sols]}

    if op == "diff":
        expr = parse(str(req.get("expr") or ""))
        var = sp.Symbol(str(req.get("var") or "x"))
        order = int(req.get("order") or 1)
        return {"ok": True, "result": str(sp.diff(expr, var, order))}

    if op == "integrate":
        expr = parse(str(req.get("expr") or ""))
        var = sp.Symbol(str(req.get("var") or "x"))
        return {"ok": True, "result": str(sp.integrate(expr, var))}

    return {"ok": False, "error": f"unknown op: {op}"}


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            out = handle(req if isinstance(req, dict) else {})
        except Exception as exc:
            out = {"ok": False, "error": str(exc)}
        sys.stdout.write(json.dumps(out) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
