"""Writes practice/index.html: sample problems to try the tutor on."""
from pathlib import Path

S, N = 18, 10  # pixels per unit, units each way
M = S * N + 22
def grid(i):
    out = [f'<svg data-graph="{i}" width="{2*M}" height="{2*M}" role="img" aria-label="Blank graph from -10 to 10">']
    for k in range(-N, N + 1):
        p = M + k * S
        c = 'axis' if k == 0 else 'grid'
        out.append(f'<path class="{c}" d="M{p} {M-N*S}V{M+N*S}M{M-N*S} {p}H{M+N*S}"/>')
        if k and k % 2 == 0:
            out.append(f'<text x="{p}" y="{M+13}" text-anchor="middle">{k}</text><text x="{M-5}" y="{M-k*S+4}" text-anchor="end">{k}</text>')
    return ''.join(out) + '</svg>'

graphs = [('Algebra', 'Graph the line y = −2x + 3.'), ('Algebra', 'Graph y = x² − 4x + 3. Label the vertex and where it crosses the x-axis.')]
others = [
    ('Physics', 'A 2 kg block slides down a frictionless 30° ramp that is 5 m long. How fast is it moving at the bottom?', ''),
    ('Coding', 'This should print the average, but it crashes on an empty list and is wrong for the others. Find both bugs.',
     '<pre>def average(nums):\n    total = 0\n    for i in range(1, len(nums)):\n        total += nums[i]\n    return total / len(nums)</pre>'),
    ('Engineering', 'A simply supported beam 6 m long carries 4 kN/m along its whole length. Find the maximum bending moment.', ''),
    ('Medicine', 'pH 7.28, PaCO₂ 30 mmHg, HCO₃⁻ 14 mEq/L, Na⁺ 140, Cl⁻ 102. Name the disorder, find the anion gap and check whether compensation is appropriate.', ''),
    ('Graduate math', 'Let f be a bounded entire function. Prove that f is constant.', ''),
]
body = ''.join(f'<section><h2>{s}</h2><p>{q}</p>{grid(i)}</section>' for i, (s, q) in enumerate(graphs))
body += ''.join(f'<section><h2>{s}</h2><p>{q}</p>{extra}<textarea aria-label="Your work: {s}" placeholder="Your work"></textarea></section>' for s, q, extra in others)
Path(__file__).with_name('index.html').write_text(f'''<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'">
<title>Practice problems for the tutor</title>
<link rel="stylesheet" href="practice.css">
<h1>Practice problems</h1>
<p>Open the tutor on this page and work through any of these with it.</p>
{body}
</html>
''', encoding='utf-8')
