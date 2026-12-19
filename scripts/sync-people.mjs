// 책 노트(content/책/*.md)의 author·translator를 모아 사람 페이지(content/사람/<이름>.md)를 만든다.
// - 공개한 책(publish: true)만 나열한다. 공개한 책이 하나도 없는 사람은 publish: false로 둔다(링크가 404가 되지 않게).
// - 서재 주인(우병현)은 penman 페이지가 대신하므로 만들지 않는다.
// - 이 스크립트가 만든 파일(generated_by: sync-people)만 고치거나 지운다. 직접 만든 파일은 건드리지 않는다.
// 사용: node scripts/sync-people.mjs   (npm run deploy가 빌드 전에 실행한다)

import fs from "node:fs"
import path from "node:path"

const BOOK_DIR = "content/책"
const PEOPLE_DIR = "content/사람"
const OWNER_NAME = "우병현"
const MARKER = "generated_by: sync-people"

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  return m ? m[1] : ""
}

function yamlListValue(fm, key) {
  const m = fm.match(new RegExp(`^${key}:[^\\n]*((?:\\r?\\n  - [^\\n]*)*)`, "m"))
  if (!m) return []
  return [...m[1].matchAll(/  - "?(.*?)"?\s*$/gm)].map((x) => x[1].replace(/\\"/g, '"')).filter(Boolean)
}

function readBooks() {
  return fs
    .readdirSync(BOOK_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const fm = frontmatter(fs.readFileSync(path.join(BOOK_DIR, f), "utf8"))
      return {
        title: f.slice(0, -3),
        published: /^publish:\s*true\s*$/m.test(fm),
        authors: yamlListValue(fm, "author"),
        translators: yamlListValue(fm, "translator"),
      }
    })
}

function collectPeople(books) {
  const people = new Map()
  const add = (name, role, book) => {
    if (name === OWNER_NAME) return
    if (!people.has(name)) people.set(name, { wrote: [], translated: [] })
    people.get(name)[role].push(book)
  }
  for (const book of books) {
    book.authors.forEach((n) => add(n, "wrote", book))
    book.translators.forEach((n) => add(n, "translated", book))
  }
  return people
}

function render(name, { wrote, translated }) {
  const visible = (list) => list.filter((b) => b.published).sort((a, b) => a.title.localeCompare(b.title, "ko"))
  const section = (heading, list) =>
    list.length ? `## ${heading}\n\n${list.map((b) => `- [[책/${b.title}|${b.title}]]`).join("\n")}\n\n` : ""
  const shownWrote = visible(wrote)
  const shownTranslated = visible(translated)
  const isPublic = shownWrote.length + shownTranslated.length > 0
  return `---
title: "${name.replace(/"/g, '\\"')}"
publish: ${isPublic}
${MARKER}
---

[[penman]]의 서재에 있는 ${name}의 책입니다.

${section("쓴 책", shownWrote)}${section("옮긴 책", shownTranslated)}`.replace(/\n+$/, "\n")
}

function isGenerated(file) {
  return fs.readFileSync(file, "utf8").includes(MARKER)
}

function main() {
  fs.mkdirSync(PEOPLE_DIR, { recursive: true })
  const people = collectPeople(readBooks())
  let written = 0
  for (const [name, roles] of people) {
    const file = path.join(PEOPLE_DIR, `${name}.md`)
    if (fs.existsSync(file) && !isGenerated(file)) continue
    const text = render(name, roles)
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) {
      fs.writeFileSync(file, text, "utf8")
      written++
    }
  }
  let removed = 0
  for (const f of fs.readdirSync(PEOPLE_DIR).filter((f) => f.endsWith(".md"))) {
    const file = path.join(PEOPLE_DIR, f)
    if (!people.has(f.slice(0, -3)) && isGenerated(file)) {
      fs.unlinkSync(file)
      removed++
    }
  }
  const publicCount = [...people.values()].filter((r) => [...r.wrote, ...r.translated].some((b) => b.published)).length
  console.log(`사람 ${people.size}명 (공개 ${publicCount}명), 새로 쓰거나 고침 ${written}, 지움 ${removed}`)
}

main()
