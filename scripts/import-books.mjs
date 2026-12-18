// 팀 위키(LLM_wiki)의 책 페이지에서 공개해도 되는 부분만 골라 content/책/에 책 노트를 만든다.
// 가져오는 것: 기본 정보, 독서 포인트(4줄과 참고 기사), 연결 포인트(태그), 함께 읽을 책(제목), 표지
// 가져오지 않는 것: 발췌문·책 속 문장(저작권), 팀원의 발췌독서 정리, raw 링크
// 이미 있는 노트는 덮어쓰지 않는다(직접 쓴 리뷰를 보호). 새 노트는 publish: false로 만든다.
//
// 사용: node scripts/import-books.mjs <LLM_wiki 경로> [책 제목 ...]

import fs from "node:fs"
import path from "node:path"

const BOOK_DIR = "content/책"
const COVER_DIR = "content/책/표지"

function readSection(body, heading) {
  const lines = body.split(/\r?\n/)
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`)
  if (start < 0) return ""
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => /^## /.test(l))
  return (end < 0 ? rest : rest.slice(0, end)).join("\n")
}

function subSection(section, heading) {
  return readSection(section.replace(/^### /gm, "## "), heading)
}

function frontmatterValue(fm, key) {
  const m = fm.match(new RegExp(`^${key}:\\s*(.*)$`, "m"))
  if (!m) return ""
  return m[1].trim().replace(/^"(.*)"$/, "$1")
}

function linkTargets(text) {
  return [...text.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)].map((m) => ({
    target: m[1].trim(),
    label: (m[2] ?? path.basename(m[1])).trim(),
  }))
}

function toTag(name) {
  const tag = name
    .replace(/[\s·]+/g, "-")
    .replace(/[^\p{L}\p{N}_\-/]/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
  return /^\d+$/.test(tag) ? `${tag}년` : tag
}

function parseBook(file, knownBooks) {
  const text = fs.readFileSync(file, "utf8")
  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
  if (!fmMatch) throw new Error(`frontmatter가 없다: ${file}`)
  const [, fm, body] = fmMatch
  const title = path.basename(file, ".md")
  const names = (key) => linkTargets(frontmatterValue(fm, key)).map((l) => l.label)

  const subtitle = (body.match(/^# .*\r?\n\r?\n> (.+)$/m) ?? [])[1] ?? ""

  const point = readSection(body, "독서 포인트")
  const pointStatus = (point.match(/^상태:\s*(.+)$/m) ?? [])[1] ?? ""
  const firstSub = point.search(/^### /m)
  const pointLines = (firstSub < 0 ? point : point.slice(0, firstSub))
    .split(/\r?\n/)
    .filter((l) => /^- /.test(l))
    .map((l) => l.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1"))
  const articles = [...subSection(point, "근거").matchAll(/\[([^\]]+)\]\((https?:[^)]+)\)/g)].map(
    (m) => `- [${m[1]}](${m[2]})`,
  )

  const keywordText = subSection(readSection(body, "연결 포인트"), "키워드")
  const relatedBooks = new Set()
  const tags = new Set()
  for (const { target, label } of linkTargets(keywordText)) {
    const bookName = target.startsWith("wiki/books/") ? path.basename(target) : target
    if (knownBooks.has(bookName) && bookName !== title) relatedBooks.add(bookName)
    else if (!target.startsWith("wiki/books/")) {
      const tag = toTag(target.includes("/") ? label : target)
      if (tag) tags.add(tag)
    }
  }
  for (const { target } of linkTargets(readSection(body, "함께 읽을 책"))) {
    const bookName = path.basename(target)
    if (knownBooks.has(bookName) && bookName !== title) relatedBooks.add(bookName)
  }

  return {
    title,
    subtitle,
    authors: names("author"),
    translators: names("translator"),
    publisher: frontmatterValue(fm, "publisher"),
    published: frontmatterValue(fm, "published"),
    isbn: frontmatterValue(fm, "isbn"),
    pointStatus,
    pointLines,
    articles,
    tags: [...tags],
    relatedBooks: [...relatedBooks],
  }
}

function yamlList(items) {
  return items.length ? `\n${items.map((i) => `  - "${i.replace(/"/g, '\\"')}"`).join("\n")}` : " []"
}

// 이 서재의 주인. 저자에 이 이름이 있으면 '쓴 책', 아니면 '읽은 책'이다.
const OWNER = { nick: "penman", name: "우병현" }

function render(book, hasCover) {
  const wrote = book.authors.includes(OWNER.name)
  const relation = wrote ? "쓴 책" : "읽은 책"
  const authorCell = book.authors.map((a) => (a === OWNER.name ? `[[${OWNER.nick}\\|${a}]]` : a)).join(", ")
  const point = book.pointLines.length
    ? [
        `> [!note] 독서 포인트 상태: ${book.pointStatus || "알 수 없음"}`,
        "> 팀 위키의 초안을 가져왔다. 공개 전에 직접 다듬는다.",
        "",
        ...book.pointLines,
        ...(book.articles.length ? ["", "**참고 기사**", "", ...book.articles] : []),
      ].join("\n")
    : "%% 팀 위키에 아직 독서 포인트가 없다. '지금 왜 이 책인가'를 4줄로 쓴다. %%"

  return `---
title: "${book.title}"
publish: false
penman: "${relation}"
author:${yamlList(book.authors)}
translator:${yamlList(book.translators)}
publisher: "${book.publisher}"
published: ${book.published || '""'}
isbn: "${book.isbn}"
cover: ${hasCover ? `"[[책/표지/${book.title}.jpg]]"` : '""'}
read: ""
rating: ""
tags:${yamlList(book.tags)}
---

${hasCover ? `![[책/표지/${book.title}.jpg|200]]\n\n` : ""}${book.subtitle ? `> ${book.subtitle}\n\n` : ""}**[[${OWNER.nick}]]이 ${wrote ? "쓴" : "읽은"} 책**

| 저자 | 역자 | 출판사 | 출간 |
|---|---|---|---|
| ${authorCell || "-"} | ${book.translators.join(", ") || "-"} | ${book.publisher || "-"} | ${book.published || "-"} |

## 독서 포인트

${point}

## 나의 리뷰

%% 여기에 리뷰를 쓴다. 책의 문장을 인용할 때는 짧게, 쪽수와 함께. 다 쓰면 맨 위 publish를 true로 바꾼다. %%

## 함께 읽을 책

${book.relatedBooks.length ? book.relatedBooks.map((b) => `- [[${b}]]`).join("\n") : "%% 아직 없음 %%"}
`
}

function main() {
  const [wikiRoot, ...only] = process.argv.slice(2)
  if (!wikiRoot) {
    console.error("사용: node scripts/import-books.mjs <LLM_wiki 경로> [책 제목 ...]")
    process.exit(1)
  }
  const booksDir = path.join(wikiRoot, "wiki/books")
  if (!fs.existsSync(booksDir)) {
    console.error(`책 폴더가 없다: ${booksDir}`)
    process.exit(1)
  }
  const allTitles = fs.readdirSync(booksDir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3))
  const knownBooks = new Set(allTitles)
  const targets = only.length ? only : allTitles
  fs.mkdirSync(COVER_DIR, { recursive: true })

  const made = []
  const skipped = []
  for (const title of targets) {
    if (!knownBooks.has(title)) {
      skipped.push(`${title} (팀 위키에 없음)`)
      continue
    }
    const out = path.join(BOOK_DIR, `${title}.md`)
    if (fs.existsSync(out)) {
      skipped.push(`${title} (이미 있음)`)
      continue
    }
    const book = parseBook(path.join(booksDir, `${title}.md`), knownBooks)
    const coverSrc = path.join(wikiRoot, "raw/assets", title, "표지.jpg")
    const hasCover = fs.existsSync(coverSrc)
    if (hasCover) fs.copyFileSync(coverSrc, path.join(COVER_DIR, `${title}.jpg`))
    fs.writeFileSync(out, render(book, hasCover), "utf8")
    made.push(`${title} (독서 포인트 ${book.pointLines.length}줄, 태그 ${book.tags.length}, 표지 ${hasCover ? "있음" : "없음"})`)
  }
  console.log(`만듦 ${made.length}권`)
  made.forEach((m) => console.log(`  + ${m}`))
  if (skipped.length) {
    console.log(`건너뜀 ${skipped.length}권`)
    skipped.forEach((s) => console.log(`  - ${s}`))
  }
}

main()
