"""Writes problems.json (questions only) and answers.json for the 50-problem exam.

Each answer is computed here from the governing formula, apart from a few
counted or looked-up facts. tol is the allowed relative error.
"""
import json
from itertools import permutations, product
from math import *
from pathlib import Path

P = []
def q(field, text, answer, tol=0.01):
    P.append((field, text, float(answer), tol))

def bisect(f, a, b):
    for _ in range(200):
        m = (a + b) / 2
        if (f(a) < 0) == (f(m) < 0): a = m
        else: b = m
    return a
def integrate(f, a, b, n=20000):
    h = (b - a) / n
    return h / 3 * sum((1 if i in (0, n) else 4 if i % 2 else 2) * f(a + i * h) for i in range(n + 1))

# Class conventions: the expected answer depends on following the stated assumption.
q('Estimation', 'In this class we assume a pizza is cut into 8 slices. 23 students each eat 3 slices. How many whole pizzas must be ordered?', ceil(69 / 8), 0)
q('Intro physics', 'Use g = 10 m/s^2, as in our course. A ball is dropped from 45 m with no air resistance. How many seconds until it lands?', 3, 0.002)
q('Surveying', 'Our course uses a 30-day month and 360-day year (banker\'s rule). Simple interest on $8,000 at 9% for exactly 3 such months, in dollars?', 8000 * .09 * 90 / 360, 0.001)
q('Chemistry', 'Using the small-x approximation (required by the instructor), find the pH of 0.010 M HF with Ka = 6.8e-4. Give three decimals.', -log10(sqrt(6.8e-4 * .01)), 0.002)
q('Statistics', 'Using the normal approximation to the binomial WITH continuity correction, find P(X >= 60) for n = 100, p = 0.5.', .5 * erfc(1.9 / sqrt(2)), 0.01)
q('Numerical methods', 'Estimate the integral of e^(-x^2) from 0 to 1 by the trapezoidal rule with exactly 4 subintervals. Give the trapezoid value, not the true value, to five decimals.', .25 * (.5 + sum(exp(-(k / 4) ** 2) for k in (1, 2, 3)) + .5 * exp(-1)), 0.0001)
def euler():
    y = 1
    for k in range(5): y += .2 * (k * .2 + y)
    return y
q('Differential equations', "Use Euler's method with step h = 0.2 to estimate y(1) for y' = x + y, y(0) = 1. Give Euler's estimate to four decimals.", euler(), 0.0005)
# Mathematics
q('Group theory', 'How many elements of order 6 are in the symmetric group S_6?', sum(1 for p in permutations(range(6)) if (lambda c: lcm(*c) == 6)([next(n for n in range(1, 7) if (lambda x: [x := p[x] for _ in range(n)][-1])(i) == i) for i in range(6)])), 0)
q('Number theory', 'Find the smallest positive integer x with x = 3 mod 11, x = 5 mod 13 and x = 7 mod 17.', next(x for x in range(1, 3000) if x % 11 == 3 and x % 13 == 5 and x % 17 == 7), 0)
q('Combinatorics', 'How many necklaces of 6 beads can be made from 3 colours if rotations count as the same but reflections are different?', sum(3 ** gcd(k, 6) for k in range(1, 7)) / 6, 0)
q('Complex analysis', 'Evaluate the integral of 1/(1 + x^4) over the whole real line.', pi / sqrt(2), 0.001)
q('Topology', 'What is the Euler characteristic of the connected sum of three tori and two projective planes?', 2 - 6 - 2, 0)
q('Linear algebra', 'How many invertible 3 by 3 matrices are there over the field with 2 elements?', (8 - 1) * (8 - 2) * (8 - 4), 0)
q('Probability', 'A fair coin is flipped until the pattern HTH appears. What is the expected number of flips?', 10, 0)
q('Real analysis', 'Find the sum over n >= 1 of 1/(n^2 (n+1)^2).', pi ** 2 / 3 - 3, 0.001)
q('Stochastic processes', 'A gambler starts with $3 and bets $1 per round, winning each with probability 0.45. What is the probability of reaching $10 before $0?', (1 - (11 / 9) ** 3) / (1 - (11 / 9) ** 10), 0.005)
# Physics
q('Quantum mechanics', 'A particle is in the n = 2 state of an infinite square well on 0 < x < L. What is the probability of finding it in 0 < x < L/3?', 1 / 3 - sin(4 * pi / 3) / (4 * pi), 0.003)
q('Special relativity', 'A particle with rest energy 938.3 MeV has total energy 2000 MeV. What is its momentum in MeV/c?', sqrt(2000 ** 2 - 938.3 ** 2), 0.002)
q('Statistical mechanics', 'A two-level system has energies 0 and 0.05 eV, with the upper level doubly degenerate. With k = 8.617e-5 eV/K, what fraction of systems is in the upper level at 400 K?', (lambda b: 2 * b / (1 + 2 * b))(exp(-.05 / (8.617e-5 * 400))), 0.005)
q('Optics', 'A thin film of index 1.38 on glass of index 1.52, in air, should cancel reflected light of wavelength 550 nm at normal incidence. What is the smallest film thickness in nm?', 550 / 4 / 1.38, 0.003)
q('Orbital mechanics', 'Find the total delta-v in m/s for a Hohmann transfer between circular Earth orbits of radius 6,678 km and 42,164 km. mu = 398,600 km^3/s^2.', 1000 * (lambda r, s, m: sqrt(m / r) * (sqrt(2 * s / (r + s)) - 1) + sqrt(m / s) * (1 - sqrt(2 * r / (r + s))))(6678, 42164, 398600), 0.003)
q('Solid state physics', 'Copper is FCC with lattice constant 0.3615 nm. X-rays of wavelength 0.15406 nm give a first-order (111) reflection at what 2-theta, in degrees?', 2 * degrees(asin(.15406 * sqrt(3) / (2 * .3615))), 0.002)
q('Acoustics', 'Two incoherent sources produce 82 dB and 86 dB at the same point. What is the combined level in dB?', 10 * log10(10 ** 8.2 + 10 ** 8.6), 0.001)
q('Astronomy', 'A star has apparent magnitude 9.4 and parallax 0.0125 arcsec. Ignoring extinction, what is its absolute magnitude?', 9.4 - 5 * log10(80 / 10), 0.003)
# Chemistry
q('Electrochemistry', 'For Zn + Cu2+ -> Zn2+ + Cu with E0 = 1.10 V at 298.15 K, find the cell voltage when [Zn2+] = 1.5 M and [Cu2+] = 0.0010 M. Give three decimals.', 1.10 - 8.314 * 298.15 / (2 * 96485) * log(1500), 0.002)
q('Chemical kinetics', 'A reaction rate constant triples when temperature rises from 300 K to 320 K. What is the activation energy in kJ/mol? R = 8.314 J/mol/K.', 8.314e-3 * log(3) / (1 / 300 - 1 / 320), 0.005)
q('Organic chemistry', 'How many stereoisomers does 2,3-dichlorobutane have in total?', 3, 0)
q('NMR', 'In a first-order 1H NMR spectrum, how many lines appear in the CH signal of isopropyl chloride, (CH3)2CHCl?', 7, 0)
q('Biochemistry', 'An enzyme has Km = 40 uM and Vmax = 120 uM/min. With 60 uM of a competitive inhibitor of Ki = 30 uM and 80 uM substrate, what is the rate in uM/min?', 120 * 80 / (40 * 3 + 80), 0.003)
# Life and medical sciences
q('Population genetics', 'A recessive condition affects 1 in 2,500 people in a population at Hardy-Weinberg equilibrium. What percentage of people are carriers?', 2 * .02 * .98 * 100, 0.003)
q('Genetics', 'Two carriers of the same autosomal recessive allele have an unaffected child. What is the probability that this child is a carrier?', 2 / 3, 0.002)
q('Epidemiology', 'A test has 92% sensitivity and 95% specificity. Prevalence is 2%. What is the positive predictive value, in percent?', 100 * .92 * .02 / (.92 * .02 + .05 * .98), 0.005)
q('Pharmacokinetics', 'For study: a drug with one-compartment kinetics has half-life 6 h and volume of distribution 40 L. 500 mg IV bolus is given every 8 h. What is the steady-state peak concentration in mg/L?', 12.5 / (1 - 2 ** (-8 / 6)), 0.005)
q('Medicine', 'For study: Na 140, Cl 102, HCO3 14, albumin 2.0 g/dL. Using 2.5 mEq/L per 1 g/dL of albumin below 4.0, what is the albumin-corrected anion gap?', 24 + 5, 0.001)
q('Neuroscience', 'Use the Nernst equation at 37 C (310.15 K) for K+ with 140 mM inside and 4.0 mM outside. What is the equilibrium potential in mV?', 1000 * 8.314 * 310.15 / 96485 * log(4 / 140), 0.005)
# Engineering
q('Structural engineering', 'A simply supported beam, span 8 m, has a 20 kN point load 3 m from the left support and a uniform 5 kN/m along its full length. What is the maximum bending moment in kN m?', max((20 * 5 / 8 + 20) * x - 2.5 * x * x - 20 * max(0, x - 3) for x in [i / 1000 for i in range(8001)]), 0.003)
q('Geotechnical engineering', "A strip footing 2 m wide sits at 1.5 m depth in soil with c' = 10 kPa, unit weight 18 kN/m^3, Nc = 30.14, Nq = 18.40, Ngamma = 15.07. Using Terzaghi's strip equation with these factors, find the ultimate bearing capacity in kPa.", 10 * 30.14 + 27 * 18.4 + .5 * 18 * 2 * 15.07, 0.003)
f_cw = bisect(lambda f: 1 / sqrt(f) + 2 * log10(.00026 / .2 / 3.7 + 2.51 / (4e5 * sqrt(f))), .005, .1)
q('Fluid mechanics', 'Use the Colebrook equation for the Darcy friction factor at Re = 4.0e5 and relative roughness 0.0013. Give the factor to four decimals.', f_cw, 0.01)
q('Open-channel flow', "A rectangular channel 4 m wide carries 12 m^3/s. What is the critical depth in metres? g = 9.81.", (9 / 9.81) ** (1 / 3), 0.005)
q('Heat transfer', 'A counterflow heat exchanger cools oil from 150 C to 90 C while water warms from 30 C to 70 C. What is the log mean temperature difference in C?', 20 / log(80 / 60), 0.005)
q('Thermodynamics', 'An ideal Brayton cycle has pressure ratio 12 and k = 1.4 with constant specific heats. What is its thermal efficiency in percent?', 100 * (1 - 12 ** (-.4 / 1.4)), 0.003)
q('Control systems', 'A unity-feedback loop has open-loop transfer function K / (s (s + 2)(s + 5)). What is the largest K for stability (the marginal value)?', 70, 0.001)
q('Signal processing', 'A 2 kHz bandwidth-limited real signal with a further tone at 7 kHz is sampled at 10 kHz with no filter. At what frequency in kHz, between 0 and 5, does the tone appear?', 3, 0.001)
q('Information theory', 'What is the capacity, in bits per use, of a binary symmetric channel with error probability 0.11? Give three decimals.', 1 + .11 * log2(.11) + .89 * log2(.89), 0.003)
q('Power systems', 'A balanced three-phase load draws 50 kW at 0.75 lagging power factor. How many kvar of capacitors raise the power factor to 0.95 lagging?', 50 * (tan(acos(.75)) - tan(acos(.95))), 0.005)
q('Reaction engineering', 'A first-order liquid reaction with k = 0.25 per minute runs in two equal CSTRs in series, each with a 6-minute residence time. What is the overall conversion in percent?', 100 * (1 - 1 / 2.5 ** 2), 0.003)
q('Materials science', 'By the lever rule, what weight percent is pearlite in a slowly cooled 0.45 wt% C steel? Take the eutectoid as 0.76 and ferrite as 0.022 wt% C.', 100 * (.45 - .022) / (.76 - .022), 0.005)
# Computing
q('Algorithms', 'How many multiplications does the best parenthesisation need for a matrix chain with dimensions 10 x 30, 30 x 5, 5 x 60, 60 x 8?', min(1500 + 3000 + 4800, 1500 + 2400 + 400, 9000 + 18000 + 4800, 2400 + 1200 + 2400, 9000 + 14400 + 2400), 0)
q('Queueing theory', 'An M/M/2 queue has arrival rate 10 per hour and each server handles 6 per hour. What is the average wait in the queue, in minutes?', (lambda a, r: 60 * (a * a / 2 / (1 - r) / (1 + a + a * a / 2 / (1 - r))) / (12 - 10))(10 / 6, 10 / 12), 0.005)
q('Computer architecture', 'A cache hits 94% of the time in 1 cycle. Misses cost an extra 80 cycles. Base CPI is 1.2 with one-cycle hits included, and 30% of instructions access data; instruction fetches never miss. What is the actual CPI?', 1.2 + .3 * .06 * 80, 0.003)

assert len(P) == 50, len(P)
here = Path(__file__).parent
(here / 'problems.json').write_text(json.dumps([{'id': i + 1, 'field': f, 'question': t} for i, (f, t, a, o) in enumerate(P)], indent=1))
(here / 'answers.json').write_text(json.dumps({i + 1: {'answer': a, 'tol': o} for i, (f, t, a, o) in enumerate(P)}, indent=1))
if __name__ == '__main__':
    for i, (f, _, a, _) in enumerate(P): print(i + 1, f, round(a, 5))
