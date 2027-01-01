"""Builds the portfolio: index.html and projects/*.html from the project list below and the write-ups in site/projects.
Run from the repository root:  python3 site/build.py"""
import html, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent; SITE = "https://jaydenjohnson55.github.io/"; GH = "https://github.com/JaydenJohnson55/"; LI = "https://www.linkedin.com/in/jayden-johnson-712851285/"; MAIL = "therealjaydennathan@gmail.com"
E = html.escape
# zone: rim = featured, mid = code is public, deep = case study. Only list a project under mid if its repository is public.
P = [
 dict(id="pharmadoc", t="PharmaDoc RAG Assistant", zone="rim", when="December 2026", tech="Python, RAG, OCR, Mistral 7B, FAISS",
  d="Ask a question about a stack of pharma supplier documents and get an answer that cites its source. Built in the Pfizer AI document externship, through Extern.", broke="One mislabeled page put the wrong materials in an answer, so I learned the labels matter more than the prompt."),
 dict(id="westside", t="Project Westside", zone="rim", when="December 2026", tests=139, tech="TypeScript, Three.js, Python, lidar", open="westside/", openl="Play it", code=GH + "JaydenJohnson55.github.io/tree/main/project-westside", img="westside-pier.jpg", wh=(1600, 900), alt="A cyclist riding toward the Santa Monica Pier sign at sunset in a 3D model of the city.",
  d="All of Santa Monica and Mar Vista at true scale, in your browser. Walk, bike or drive real streets under the real sun and weather, or look down over real aerial photos.", broke="Test riders kept falling through bridges, because aerial scans can't see the road underneath."),
 dict(id="invisible", t="Invisible to AI", zone="rim", when="December 2026", tech="React, research, primary sources", open="invisible-to-ai/", openl="Read it", img="invisible-to-ai.jpg", wh=(1280, 800), alt="Opening screen of the article Invisible to AI, with the court filing beside the headline.",
  d="An interactive article on the face search that sent an innocent man to jail, with the court record, the research, a quiz and a campus poll."),
 dict(id="financeagent", t="Personal Finance Agent", zone="mid", when="November 2026", tests=28, tech="Python, Claude tool use", code=GH + "personal-finance-agent", img="finance-spending.jpg", wh=(1000, 533), alt="Stacked bar chart of spending by category over three months.",
  d="Ask a bank statement questions in plain English. It finds subscriptions, price hikes and double charges.", broke="It called car insurance a subscription, and hid the odd purchase inside its own average."),
 dict(id="earnings", t="Earnings Call Analyst", zone="mid", when="November 2026", tests=26, tech="Python, finance NLP, Claude API", code=GH + "earnings-call-analyst", img="earnings-report.jpg", wh=(920, 575), alt="Earnings report page with tone bars for prepared remarks and questions.",
  d="Pulls guidance, risks, tone and analyst worries out of an earnings call, then compares quarters.", broke="An analyst's question got counted as the company raising guidance."),
 dict(id="prioritizer", t="AI Use-Case Prioritizer", zone="mid", when="November 2026", tests=27, tech="Python, scoring model, matplotlib", code=GH + "ai-use-case-prioritizer", img="prioritizer-chart.jpg", wh=(1000, 785), alt="Scatter chart of ten AI use cases by value and ease.",
  d="Turns stakeholder interviews into a ranked AI roadmap, then stress-tests the ranking.", broke="The biggest pain point was missed, because nobody had listed the words \"by hand.\""),
 dict(id="coachbot", t="AI Coaching Chatbot", zone="deep", when="Summer 2026", tests=10, tech="Python, Claude API, Flask", img="coachbot-chat.jpg", wh=(1200, 1200), alt="Chat window where a player asks for help and the bot suggests a drill.",
  d="Answers players' questions the way their coach would. First built at Scottsdale Basketball.", broke="It scored 19 of 20 on questions I had tuned it on. On new ones it got 7 of 11, and I report that number."),
 dict(id="vision", t="Vision Production Inspection", zone="deep", when="2026", tests=8, tech="Python, OpenCV", img="vision-output.jpg", wh=(960, 720), alt="Tray of washers with good parts circled green and defects circled orange and purple.",
  d="Counts parts in production photos and rejects the bad ones, in about 50 ms a photo.", broke="100% on easy photos. On harder ones it caught only 14 of 39 chipped parts, until I measured edges instead of area."),
 dict(id="crm", t="CRM to ERP Sync", zone="deep", when="2026", tests=17, tech="Python, SQL, SQLite", img="crm-revenue.jpg", wh=(1200, 540), alt="Bar chart of monthly revenue.",
  d="Cleans messy sales exports and loads each closed deal into a finance database exactly once.", broke="Renaming six columns broke everything. Now it looks at the values, not only the headers."),
 dict(id="jarvis", t="Jarvis", zone="deep", when="2026", tests=12, tech="Python, Claude tool use",
  d="An assistant that cleans up folders and finds duplicates. It asks before moving anything, and can undo all of it."),
 dict(id="kalshi", t="Prediction Market Trading Bot", zone="deep", when="Fall 2026", tech="Kalshi API, risk rules, web dashboard",
  d="Traded real money on Kalshi from a $10 bankroll, under limits the strategy couldn't override. Retired.", broke="A popular TikTok timing rule lost money when I tested it. Backtest first."),
 dict(id="clipbot", t="TikTok Clip Bot", zone="deep", when="Fall 2026, in progress", tech="Automation, Buffer",
  d="Finds funny moments in Kick and Twitch streams, captions them and queues them to post."),
 dict(id="pythonia", t="Pythonia Quest", zone="deep", when="Fall 2026", tech="JavaScript, HTML, AI chatbot",
  d="A sci-fi RPG I built to teach myself Python, with an AI helper inside the game."),
]
CSP = "default-src 'none'; img-src 'self' data:; style-src 'self'; font-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'"
ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2314573f'/%3E%3Cpath d='M20 7v12a5 5 0 0 1-10 0' fill='none' stroke='%23fff' stroke-width='3.6'/%3E%3C/svg%3E"
def head(title, desc, up, path, img="assets/img/westside-pier.jpg"):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{SITE}{path}">
<meta property="og:title" content="{E(title)}"><meta property="og:description" content="{E(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="{SITE}{path}"><meta property="og:image" content="{SITE}{img}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{ICON}">
<link rel="preload" href="{up}assets/fonts/red-hat-display-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{up}assets/site.css">
</head>
'''
def nav(up): return f'''<a class="skip" href="#main">Skip to content</a>
<header class="nav"><a class="me" href="{up or './'}">Jayden Johnson</a><nav aria-label="Main"><a href="{up}#projects">Projects</a><a href="{up}#about">About</a><a class="btn small" href="{up}#contact">Get in touch</a></nav></header>
'''
def foot(up): return f'''<footer><p>Jayden Johnson, Los Angeles</p><p><a href="{LI}" rel="noopener">LinkedIn</a> <a href="{GH}" rel="noopener">GitHub</a> <a href="mailto:{MAIL}">Email</a></p></footer>
<script src="{up}assets/site.js" defer></script>
</body>
</html>
'''
def pic(p, up, lazy=True): s = p.get("img"); return "" if not s else f'<img src="{up}assets/img/{s}" width="{p["wh"][0]}" height="{p["wh"][1]}" alt="{E(p["alt"])}"{" loading=lazy" if lazy else ""}>'
def links(p, up, full=False):
    o = []
    if p.get("open"): o.append(f'<a class="btn" href="{up}{p["open"]}">{p["openl"]}<span class="vh">: {E(p["t"])}</span></a>')
    if not full: o.append(f'<a class="{"btn quiet" if o or p.get("code") else "btn quiet"}" href="{up}projects/{p["id"]}.html">{"About it" if p["id"] == "invisible" else "How I built it"}<span class="vh">: {E(p["t"])}</span></a>')
    if p.get("code"): o.append(f'<a class="btn quiet" href="{p["code"]}" rel="noopener">Code<span class="vh"> for {E(p["t"])}, on GitHub</span></a>')
    return f'<p class="links">{"".join(o)}</p>'
SCORE = """<table class="score"><caption>Test on a 12-page sample file</caption><tr><th>Answers with the right facts</th><td>6 of 6</td></tr><tr><th>Sent to the right document type</th><td>4 of 6</td></tr><tr><th>Average response</th><td>3.3 seconds</td></tr><tr><th>Models used</th><td>Open source only</td></tr></table>"""
def card(p):
    b = f'<p class="broke"><b>What broke:</b> {E(p["broke"])}</p>' if p.get("broke") else ""; m = " ".join(f"<span>{E(v)}</span>" for v in (p["when"], p["tech"], f'{p["tests"]} tests' if p.get("tests") else "") if v)
    title = f'<h3><a href="projects/{p["id"]}.html">{E(p["t"])}</a></h3>'; meta = f'<p class="meta">{m}</p>'
    if p["zone"] == "deep": return f'<article class="case" id="{p["id"]}"><div>{title}{meta}</div><div><p>{E(p["d"])}</p>{b}</div><p class="links"><a class="btn quiet" href="projects/{p["id"]}.html">Case study<span class="vh">: {E(p["t"])}</span></a></p></article>'
    return f'<article class="card" id="{p["id"]}">{pic(p, "") or SCORE}<div>{title}<p>{E(p["d"])}</p>{b}{meta}{links(p, "")}</div></article>'
def group(z, title, sub): return f'<section class="group {z}"><header><h2>{title}</h2><p>{sub}</p></header><div class="cards">{"".join(card(p) for p in P if p["zone"] == z)}</div></section>'
def index():
    now = [("Pfizer, through Extern", "AI Document Intelligence extern"), ("Handshake AI", "AI Training Fellow"), ("Santa Monica College", "Business student, AI focus"), ("Break Through Tech AI", "Starting winter 2027")]
    return head("Jayden Johnson, AI and data projects", "AI and data projects by Jayden Johnson: document AI, data tools and a 3D city, each with tests, results and what went wrong.", "", "") + f'''<body class="home">
{nav("")}<main id="main">
<section class="hero"><div>
<h1>I'm Jayden Johnson.<br>I build AI and data tools, and I test them hard.</h1>
<p>Every project here comes with its results and an honest note on what broke. I'm looking for data, AI and business analyst internships for summer 2027.</p>
<p class="links"><a class="btn" href="#projects">See the projects</a><a class="btn quiet" href="#contact">Get in touch</a></p></div>
<dl class="now">{"".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in now)}</dl></section>
<div id="projects">
{group("rim", "Featured work", "Project Westside and Invisible to AI run right in your browser.")}
{group("mid", "Code on GitHub", "Clone it and run the tests. All three work offline without an API key.")}
{group("deep", "Case studies", "The code isn't public, but I'm happy to walk you through any of these.")}
</div>
<section class="about" id="about"><div><h2>About me</h2>
<p>I'm a first-generation college student from Los Angeles. I'm transferring to a four-year school in fall 2027, on a path from data analytics to machine learning and, eventually, quant finance.</p>
<p>At Handshake AI I find where models get things wrong so they can be fixed. In the Pfizer externship I build tools that read, sort and search pharma documents. I'm also taking Calculus I.</p>
<p>Before this I played college basketball on scholarship at Dakota State. Now I coach youth players in Santa Monica.</p></div>
<div><h2>How I work</h2>
<p>I don't trust a number until I've tried to break it. When my chatbot scored 19 out of 20, I wrote new questions and it got 7 out of 11. That second number is the one I report.</p>
<p>Security counts too. In December I had AI go through my projects the way a hacker would, and fixed what turned up, like a note that could run a formula in someone's spreadsheet.</p>
<p>AI, mostly Claude, helped with every project here, from writing code to drafting these write-ups. My part is deciding what to build, testing whether it works, and catching it when it doesn't.</p></div></section>
<section class="contact" id="contact"><h2>Get in touch</h2><p>If you're hiring for summer 2027, or just want a walkthrough of a project, email is the best way to reach me.</p>
<p class="links"><a class="btn light" href="mailto:{MAIL}">{MAIL}</a><button class="btn line" id="copy" type="button" data-copy="{MAIL}">Copy email</button><a class="btn line" href="{LI}" rel="noopener">LinkedIn</a><a class="btn line" href="{GH}" rel="noopener">GitHub</a></p></section>
</main>
{foot("")}'''
def page(i, p):
    a, b = P[i - 1], P[(i + 1) % len(P)]; body = (ROOT / "site/projects" / f'{p["id"]}.html').read_text(); hero = pic(p, "../", False) if p["id"] == "westside" else ""
    stack = re.search(r'\s*<p class="stack">(.*?)</p>', body, re.S)
    if stack: body = body.replace(stack.group(0), "")
    facts = [("When", E(p["when"])), ("Made with", stack.group(1).strip() if stack else E(p["tech"]))] + ([("Automated tests", str(p["tests"]))] if p.get("tests") else [])
    return head(f'{p["t"]} by Jayden Johnson', p["d"], "../", f'projects/{p["id"]}.html') + f'''<body class="project">
{nav("../")}<main id="main"><header class="title"><div><h1>{E(p["t"])}</h1><p class="lead">{E(p["d"])}</p>{links(p, "../", True) if p.get("open") or p.get("code") else ""}</div></header>
{f'<figure class="wide">{hero}</figure>' if hero else ""}<div class="read"><dl class="facts">{"".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in facts)}</dl>
<div class="story">
{body}</div></div>
<nav class="more" aria-label="More projects"><a href="{a["id"]}.html"><small>Previous</small>{E(a["t"])}</a><a href="{b["id"]}.html"><small>Next</small>{E(b["t"])}</a></nav></main>
{foot("../")}'''
if __name__ == "__main__":
    (ROOT / "projects").mkdir(exist_ok=True); (ROOT / "index.html").write_text(index())
    for i, p in enumerate(P): (ROOT / "projects" / f'{p["id"]}.html').write_text(page(i, p))
    print("built", len(P) + 1, "pages")
