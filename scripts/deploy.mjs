// 사이트를 빌드해 gh-pages 브랜치에 올린다(GitHub Pages가 이 브랜치를 보여 준다).
// 사용: npm run deploy
// 강제 푸시를 하지 않는다. gh-pages의 기록 위에 새 빌드를 커밋으로 쌓는다.

import { execSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const WORKTREE = ".deploy"
const BRANCH = "gh-pages"

function run(cmd, opts = {}) {
  console.log(`$ ${cmd}`)
  return execSync(cmd, { stdio: "inherit", ...opts })
}

function hasRemoteBranch() {
  try {
    execSync(`git ls-remote --exit-code --heads origin ${BRANCH}`, { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

function prepareWorktree() {
  if (fs.existsSync(WORKTREE)) run(`git worktree remove --force ${WORKTREE}`)
  if (hasRemoteBranch()) {
    run(`git fetch origin ${BRANCH}`)
    run(`git worktree add -B ${BRANCH} ${WORKTREE} origin/${BRANCH}`)
  } else {
    run(`git worktree add --detach ${WORKTREE}`)
    run(`git checkout --orphan ${BRANCH}`, { cwd: WORKTREE })
  }
  for (const entry of fs.readdirSync(WORKTREE)) {
    if (entry !== ".git") fs.rmSync(path.join(WORKTREE, entry), { recursive: true, force: true })
  }
}

function main() {
  run("node scripts/sync-people.mjs") // 공개 상태가 바뀐 책에 맞춰 사람 페이지를 고친다. 바뀌면 main에도 커밋한다
  run("npx quartz build")
  fs.cpSync("standalone", "public", { recursive: true }) // Quartz를 거치지 않는 단독 화면(지식그래프 등). Quartz는 .html 확장자를 떼므로 따로 복사한다
  prepareWorktree()
  fs.cpSync("public", WORKTREE, { recursive: true })
  fs.writeFileSync(path.join(WORKTREE, ".nojekyll"), "")
  run("git add -A", { cwd: WORKTREE })
  const changed = execSync("git status --porcelain", { cwd: WORKTREE }).toString().trim()
  if (!changed) {
    console.log("바뀐 것이 없어 올리지 않는다.")
  } else {
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ")
    run(`git commit -q -m "deploy: ${stamp}"`, { cwd: WORKTREE })
    run(`git push origin ${BRANCH}`, { cwd: WORKTREE })
  }
  run(`git worktree remove --force ${WORKTREE}`)
}

main()
