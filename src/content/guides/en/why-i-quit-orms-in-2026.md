---
title: "Why I Quit ORMs in 2026"
description: "Three reasons I dropped the ORM: a needless layer slowing every request, select * and N+1 by default, and queries in handlers that can't be tested."
category: "architecture"
publishedAt: "2026-12-06"
readingTime: "5 min read"
relatedProject: "fondasi-go"
---

Twenty years ago, writing SQL by hand was tedious and dangerous. A typo in a column name only surfaced at runtime. Concatenating user input into a query could compromise the whole database (SQL injection). Every result row had to be mapped into objects manually. And each database spoke a slightly different SQL dialect. ORMs promised a way out of all of it: write plain code in your own language, let the library handle the SQL — safer, and portable across databases.

The promise was kept, and the price was considered fair. Humans wrote every line back then, and the help was genuinely needed.

But three things changed. First, humans no longer write the code — AI agents write SQL as fluently as any programming language, so "easier to write" is no longer a reason. Second, the original problems now have cheaper answers: placeholders handle injection without an ORM, generators check SQL before deploy, fetching 3 columns is just writing 3 columns. Third — and this is the bitter part — the price is still paid in full on every request, long after the benefits stopped mattering.

I quit ORMs for three reasons. Not to follow a trend — all three bit me in real applications, and all three trace back to one root cause: the ORM is a layer that doesn't need to exist.

## 1. A needless layer slowing every request

Every incoming request passes through this: request → ORM → query builder → SQL → database. But all the application needs is the endpoint: SQL to the database. The middle layer adds nothing for the app — it only translates, and every translation costs time, costs memory, and can go wrong.

It's a tollbooth on an open road. The booth isn't evil. But if the road is open, what's the booth for?

In 2026 the case for it keeps thinning. The layer once helped because humans hated writing SQL. Now AI agents write the code, and they write SQL just as fluently. What remains is pure overhead — stack your app never needed in the first place.

## 2. Select * and N+1 by default

This isn't theory; it's habit shaped by defaults. Two things every ORM user has done:

```php
$posts = Post::all(); // every column, every row, unnoticed
```

```php
foreach ($posts as $post) {
    echo $post->comments->count(); // one query per post, silently
}
```

The first fetches every column including ones never displayed — and six months later silently drags along a newly added sensitive column, with zero lines of query code changed. The second looks cheap (`$post->comments` reads like data already there) while hitting the database per row. Ten rows, eleven queries.

Note the word "prone", not "certain". The defaults are the problem: fetch everything, load relations later. You can fight it with a limit here, an eager-load there — but that means constantly working around your own tool's factory settings. A good tool doesn't need workarounds for everyday cases.

Hand-written queries don't have this problem, for the plain reason that what's fetched is written down. Want 3 columns, write 3 columns. Want a comment count, write `COUNT` in a single query. Nothing hidden, nothing leaking quietly.

## 3. Queries in handlers can't be tested

This is the habit ORMs breed: because queries assemble from small pieces, the pieces get written where they're needed — inside the handler, tangled with validation, HTTP requests, and response shaping. Your data logic can't be called on its own. Want to verify "is this notes-listing query correct?" — boot HTTP first, fake a request, parse the response.

Compare a query as a standalone function:

```php
// plain function, knows nothing about HTTP
function listNotes($db, $userId, $limit, $offset) {
    return $db->query(
        "SELECT id, title FROM notes WHERE user_id = ? LIMIT ? OFFSET ?",
        [$userId, $limit, $offset]
    );
}
```

Testing it means calling it directly with a fake user ID. No server, no request, no framework booted. Services using it stay testable too, since their only dependency is a function with clear inputs and outputs.

The rule is simple: if testing one query requires booting the entire application, the query lives in the wrong place.

## So what's the fix?

Remove the layer, but don't go back to scattered SQL. In [fondasi](https://github.com/maulanashalihin/fondasi) (Go) and [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust) the pattern is always the same four steps:

**1. SQL lives in dedicated files, one query one name.** Not in handlers, not scattered. One `queries/notes.sql` holds everything:

```sql
-- name: ListNotesPage
SELECT id, title FROM notes
WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?;
```

**2. Queries are called as plain functions.** The functions get generated from that file (automatic in Go, a thin wrapper in Rust). Handlers never see SQL — they just call:

```go
rows, _ := a.Q.ListNotesPage(ctx, gen.ListNotesPageParams{
    UserID: u.ID, Limit: 20, Offset: 0,
})
```

Testing means calling the function directly. Reusing it on three pages means three calls. Nothing can mis-assemble because nothing gets assembled.

**3. Ownership is always inside the query.** Every user-data query carries `WHERE user_id = ?`. Not checked afterwards — the condition is part of the fetch. Forgetting is impossible, because there is no separate step to forget.

**4. Columns named one by one, every filter backed by an index.** No `*`, so sensitive columns never tag along. And every filtered column has its matching index in the migration file, sitting next to the query.

That's it. Four steps, no magic library. The result: no layer between request and database, no silent select *, no invisible N+1, and every query testable with a single function call.

## Conclusion

Three reasons, one root: a needless layer. It slows every request for work whose result never changes, its defaults push select * and N+1, and its assembly style drags data logic into handlers until it's untestable. Remove the layer — write the SQL directly, wrap it in one function — and all three disappear at once.

Full examples of the pattern live in [fondasi](https://github.com/maulanashalihin/fondasi) (Go) and [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust).
