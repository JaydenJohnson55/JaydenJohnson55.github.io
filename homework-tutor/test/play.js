// Lets a tester use the real extension by hand, with the AI's side played by
// whoever is testing. Usage: node test/play.js <folder>
// Write commands to <folder>/do.js as the body of an async function with
// { page, panel, context, plan, requests, shot }, then read <folder>/out.txt.
//   plan.push({ text, tools: [[name, input]] })   queues the AI's next replies
//   await shot('name')                            saves name-page.png and name-panel.png
process.env.PLAY = process.argv[2];
await import('./e2e.js');
