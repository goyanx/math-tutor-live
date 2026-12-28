export type DerivationStep = {
  title: string;
  latex: string;
  explanation: string;
};

export type Derivation = {
  id: string;
  problem: string;
  notation: string;
  steps: DerivationStep[];
  spokenSummary: string;
  source: "mock" | "openrouter" | "demo";
};

export const PARTICLE_IN_BOX: Derivation = {
  id: "qm-particle-in-a-box",
  problem: "Infinite square well: find the energy eigenvalues $E_n$ for a particle of mass $m$ in $0 < x < L$.",
  notation: "Griffiths / standard QM: $\\hbar$, $\\psi_n(x)$, infinite walls at $x=0$ and $x=L$.",
  source: "demo",
  spokenSummary:
    "The walls force the wavefunction to vanish at x equals 0 and L, so only standing waves fit. That quantizes the energy as n squared pi squared h-bar squared over 2 m L squared.",
  steps: [
    {
      title: "Time-independent Schrödinger equation",
      latex: "-\\frac{\\hbar^{2}}{2m}\\frac{d^{2}\\psi}{dx^{2}} + V(x)\\psi = E\\psi",
      explanation:
        "Inside the well $V=0$. Outside, $V=\\infty$, so $\\psi=0$ there. Continuity then requires $\\psi(0)=\\psi(L)=0$.",
    },
    {
      title: "Interior equation",
      latex: "\\frac{d^{2}\\psi}{dx^{2}} = -k^{2}\\psi,\\qquad k\\equiv\\frac{\\sqrt{2mE}}{\\hbar}",
      explanation: "With $V=0$ the ODE is a constant-coefficient wave equation. Assume $E>0$.",
    },
    {
      title: "General solution",
      latex: "\\psi(x) = A\\sin(kx) + B\\cos(kx)",
      explanation: "Sine and cosine form a complete basis for this linear ODE.",
    },
    {
      title: "Boundary condition at $x=0$",
      latex: "\\psi(0)=B=0 \\implies \\psi(x)=A\\sin(kx)",
      explanation: "The cosine term cannot vanish at the origin unless $B=0$.",
    },
    {
      title: "Boundary condition at $x=L$",
      latex: "\\psi(L)=A\\sin(kL)=0 \\implies kL=n\\pi,\\quad n=1,2,3,\\ldots",
      explanation:
        "$A=0$ is the trivial solution. Negative $n$ repeats the same states; $n=0$ gives $\\psi=0$.",
    },
    {
      title: "Quantized wave numbers and energies",
      latex: "k_n=\\frac{n\\pi}{L},\\qquad E_n=\\frac{n^{2}\\pi^{2}\\hbar^{2}}{2mL^{2}}",
      explanation: "Solve $k=\\sqrt{2mE}/\\hbar$ for $E$. The ground state is $n=1$, not $n=0$.",
    },
    {
      title: "Normalized eigenfunctions",
      latex: "\\psi_n(x)=\\sqrt{\\frac{2}{L}}\\sin\\!\\left(\\frac{n\\pi x}{L}\\right)",
      explanation: "Fix $A$ by $\\int_0^L |\\psi_n|^2\\,dx=1$. These $\\psi_n$ are the stationary states.",
    },
  ],
};

export function mockCheckWork(userWork: string): {
  firstWrongLine: string | null;
  feedback: string;
  derivation: Derivation;
} {
  const text = userWork.toLowerCase();
  const mentionsN0 = /\bn\s*=\s*0\b/.test(text) || text.includes("n=0");
  if (mentionsN0) {
    return {
      firstWrongLine: "n = 0",
      feedback:
        "The first problem is allowing $n=0$. That makes $\\psi=0$ everywhere, which is not a physical state. The allowed labels start at $n=1$.",
      derivation: PARTICLE_IN_BOX,
    };
  }
  return {
    firstWrongLine: null,
    feedback:
      "I do not see an obvious early mistake in the text I was given. Next, impose $\\psi(L)=0$ to quantize $k$.",
    derivation: {
      ...PARTICLE_IN_BOX,
      steps: PARTICLE_IN_BOX.steps.slice(0, 4),
      spokenSummary: "Your early steps look consistent. The next move is the boundary condition at x equals L.",
    },
  };
}
