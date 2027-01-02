#!/usr/bin/env node
// Hermes Analyse only: no silent partial answer, no extra inference or retry.
const { spawn } = require('node:child_process');
const LIMIT = 1800;
const MAX_OUTPUT = 128 * 1024;

function validAnswer(stdout) {
  // Quiet Hermes prints the answer followed by a session_id line.
  // Paperclip measures JavaScript UTF-16 code units, not Unicode code points.
  const session = /\nsession_id:[ \t]*\S+[ \t]*\r?\n?$/u.exec(stdout);
  if (!session) return false;
  const answer = stdout.slice(0, session.index).trim();
  return answer.length > 0 && answer.length <= LIMIT && !/^session_id:/m.test(answer);
}

function main(args) {
  const query = args[0] === 'chat' && args.some(a => a === '-q' || a === '--query');
  // Adapter environment probes do not run inference.
  if (!query && !args.some(a => a === '--version' || a === '--help' || a === '-h')) {
    console.error('Hermes analysis guard error: unexpected invocation.');
    process.exitCode = 1;
    return;
  }
  if (query && !args.some(a => a === '-Q' || a === '--quiet')) {
    console.error('Hermes analysis guard error: quiet mode required.');
    process.exitCode = 1;
    return;
  }
  const child = spawn('hermes', args, { stdio: ['ignore', query ? 'pipe' : 'inherit', 'inherit'] });
  let size = 0, overflow = false;
  const chunks = [];
  if (query) child.stdout.on('data', chunk => {
    size += chunk.length;
    if (size > MAX_OUTPUT) {
      overflow = true;
      child.kill('SIGKILL');
    } else chunks.push(chunk);
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => child.kill(signal));
  child.on('error', () => {
    console.error('Hermes analysis guard error: CLI could not start.');
    process.exitCode = 1;
  });
  child.on('close', code => {
    if (code !== 0 || overflow) {
      if (overflow) console.error("Hermes analysis guard error: output buffer exceeded; no partial answer published.");
      process.exitCode = code > 0 ? code : 1;
      return;
    }
    if (!query) return;
    const stdout = Buffer.concat(chunks).toString('utf8');
    if (!validAnswer(stdout)) {
      // No response text on stdout: Paperclip must not publish a clipped result.
      console.error('Hermes analysis guard error: answer exceeds 1800 characters or has invalid quiet output; no partial answer published. Run a narrower analysis.');
      process.exitCode = 1;
      return;
    }
    process.stdout.write(stdout);
  });
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { validAnswer };
