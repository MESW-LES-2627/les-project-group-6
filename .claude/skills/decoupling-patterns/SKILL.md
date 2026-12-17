---
name: decoupling-patterns
description: Scan the repository (apps/backend and apps/frontend) for tight coupling and recommend which GoF design pattern from the refactoring.guru catalog (https://refactoring.guru/design-patterns/catalog) would reduce it. Use when asked to "reduce coupling", "decouple", "which design pattern fits here?", "find pattern opportunities", "apply a design pattern from refactoring.guru", or when a module imports too many others, a service `new`s its collaborators, bounded contexts call each other directly, or a constructor keeps growing.
---

# Decoupling with design patterns

Find the places in this repository where modules know too much about each other, and recommend the design pattern from the [refactoring.guru catalog](https://refactoring.guru/design-patterns/catalog) that would loosen that coupling. Each recommendation must name a real file, show the coupling, and say what changes once the pattern is in place.

This skill is about **coupling**. For domain-model rules (anemic entities, value objects, ORM leaks, aggregates), use the `oop-ddd-review` skill. Its rule **R7 (Proportionality)** also applies here: a pattern only counts if it removes coupling that hurts today or that a known change will hurt. A pattern added for its own sake is a finding against it.

## Project context

- Backend: `apps/backend/src/` (Express 5 + TypeScript, `pg` + Drizzle as a query builder). Features are grouped by bounded context: `reading/`, `library/`, `groups/`, `social/`, `statistics/`, `explore/`, plus `book/`, `review/`, `user/`, `auth/`, `image-upload/`. Each feature has `<name>.ts` (domain), `<name>-service.ts`, `<name>-repository.ts`, `<name>-dto.ts`, `<name>-routes.ts`. Wiring happens in `api/api-builder.ts` (Builder), `api/router.ts` (director) and `server.ts` (composition root).
- Frontend: `apps/frontend/src/` (Vue 3). `services/api.ts` only re-exports the per-feature modules in `services/api/` (HTTP core in `services/api/http.ts`); `services/home.ts` is the Facade of the home page; `services/` also has `auth.ts`, `chat-socket.ts`, `image-upload.ts`, `session.ts`; `stores/` the session store; `views/` one component per page.
- Patterns already in place, documented in `docs/design.md` §5 and the iteration logs: **State** (reading status), **Observer** (domain events, the streak listeners), **Adapter** (`BookCatalog` port, Open Library), **Strategy** (challenge scoring), **Decorator** (`CachedBookCatalog`), **Builder** (`ApiBuilder`), **Factory Method** (`createScoreStrategies`), **Chain of Responsibility** (`ModerationChain`), **Facade** (frontend `services/home.ts` for the home page), plus Template Method, Factory methods (`create`/`reconstitute`) and Null Object. Read `docs/design.md` §5 and §6 before recommending, so you do not propose what already exists or a smell already fixed. Do recommend **extending** an existing pattern when that is the cheaper fix (e.g. one more listener instead of a direct call).

## How to run the analysis

1. **Scope.** The diff (`git diff main...HEAD -- apps/`) or the folders the user named. With no scope, cover both apps, backend first.
2. **Measure coupling** with the commands below. They give candidates, not findings.
3. **Read each candidate** and decide which kind of coupling it is (table in "Coupling smells").
4. **Pick a pattern** from the catalog map. Prefer the simplest one; "no pattern, just move the code" is a valid answer.
5. **Check proportionality** (R7 in `oop-ddd-review`): is there branching that grows, a second implementation, a planned variant, or a context boundary being crossed? If not, drop the finding or downgrade it.
6. **Report** in the output format. Do not edit code unless the user asks. When the user asks to apply one, do it in its own commit with tests, update `docs/design.md` §5 and the current iteration log (see `AGENTS.md`).

### Measure coupling

Run from the repository root.

```bash
# Fan-out: files that import the most other project modules (top candidates for Facade/Mediator)
for f in $(find apps/backend/src apps/frontend/src \( -name '*.ts' -o -name '*.vue' \) | grep -v __tests__); do
  printf '%s %s\n' "$(grep -cE "^import .* from '(\.{1,2}/|@/)" "$f")" "$f"; done | sort -rn | head -20

# Fan-in: modules imported by the most files (changes there ripple widely)
grep -rhoE "from '(\.{1,2}/)+[^']+'" apps/backend/src | sed -E "s#from '(\.\./|\./)+##; s#'##" | sort | uniq -c | sort -rn | head -20

# Cross-context imports in the backend: one bounded context reaching into another
for ctx in reading library groups social statistics explore book review user; do
  echo "== $ctx imports:"; grep -rhoE "from '(\.\./)+(reading|library|groups|social|statistics|explore|book|review|user)/[^']*" apps/backend/src/features/$ctx 2>/dev/null \
  | grep -vE "/$ctx/" | sed -E "s#from '(\.\./)+##" | sort | uniq -c | sort -rn; done

# Services that depend on another context's *service* (not a port or an event): Observer/Mediator/Facade candidates
grep -rnE "import .*Service.* from '(\.\./)+" apps/backend/src/features --include='*-service.ts'

# Concrete construction inside services or routes: who chooses the implementation? (Factory Method / Abstract Factory / DI)
grep -rnE "new [A-Z][A-Za-z]+(Repository|Service|Query|Catalog|Storage|Client)\(" apps/backend/src --include='*.ts' | grep -vE 'server\.ts|api-builder\.ts|router\.ts'

# Long constructor parameter lists and optional dependencies (open smell in design.md §6)
grep -rnE "\?: I?[A-Z][A-Za-z]+(Repository|Service|Query)|undefined,? *(//|$)" apps/backend/src --include='*.ts'

# Branching on a kind/type/status that may grow (Strategy/State/Visitor/Command)
grep -rnE "switch \(|\.kind ===|\.type ===|\.status ===|instanceof " apps/backend/src apps/frontend/src --include='*.ts' --include='*.vue' | grep -v __tests__

# Frontend: components that call fetch/axios or build URLs themselves instead of the API client
grep -rnE "fetch\(|axios|/api/" apps/frontend/src/views apps/frontend/src/components | grep -v __tests__

# Frontend: size of the API client (a god module every view depends on)
wc -l apps/frontend/src/services/*.ts apps/frontend/src/services/api/*.ts; cat apps/frontend/src/services/api/*.ts | grep -c "^export "
grep -rlE "services/api'" apps/frontend/src | wc -l
```

## Coupling smells → patterns

| Coupling you find | Why it hurts | Pattern(s) to consider |
|---|---|---|
| A service in one context calls a service in another after doing its job (e.g. reading → statistics) | Changing the callee breaks the caller; adding a reaction edits the caller | **Observer** (publish a domain event; reuse the existing listener lists) |
| Several objects talk to each other in a web (chat, invites, groups, notifications calling each other) | Every change touches N classes | **Mediator** |
| A route, view or service imports many modules of one subsystem to do one thing | Callers know the subsystem's internals | **Facade** (one entry point per context or screen) |
| A service `new`s a concrete repository, client or calculator | Cannot swap or test without editing the service | **Factory Method**, **Abstract Factory** (families: Drizzle vs in-memory, Supabase vs local storage) or plain constructor injection |
| Constructor with many parameters, some optional or passed as `undefined` | Every caller and test must know the whole list | **Builder** for wiring, **Facade/parameter object** to group collaborators, or split the service (SRP) |
| Code calls an external API or library shape directly (Supabase, Open Library, Socket.IO) | The domain changes when the vendor changes | **Adapter** (port owned by us), **Proxy** for lazy/remote/guarded access |
| Cross-cutting behaviour (cache, logging, auth check, retries) mixed into a class | Two reasons to change, duplicated in each class | **Decorator** or **Proxy** |
| `switch`/`if` on a type or metric that keeps growing | Every new variant edits the same function | **Strategy**; **State** for status lifecycles; **Visitor** when many operations run over a fixed set of types |
| Request handling or validation in a long sequence of `if` blocks | The sequence is hard-wired in one place | **Chain of Responsibility** (Express middleware already is one: reuse it) |
| UI action that must be queued, undone, retried or logged | Caller knows how and when the action runs | **Command** (with **Memento** for undo, e.g. form drafts) |
| Two hierarchies that multiply (e.g. notification type × channel, export format × report) | Class explosion, every combination a class | **Bridge** |
| Tree of items handled one by one (nested folders, tags, comments) | Client code checks "is it a leaf?" everywhere | **Composite**, **Iterator** for walking it |
| Algorithm skeleton copied with small differences in several classes | Fixes must be applied in each copy | **Template Method** (or Strategy if composition fits better) |
| Heavy duplicated immutable data in memory (many identical book covers, genres) | Memory and change cost | **Flyweight**, only with measured need |
| Copying configured objects field by field (test fixtures, cloned challenges) | Caller must know every field | **Prototype** |
| Global access to a shared resource | Hidden dependency, hard to test | **Singleton** only for the DB pool, and say why; otherwise inject it |

## Catalog reference (refactoring.guru)

Cite the pattern page when you recommend it: `https://refactoring.guru/design-patterns/<slug>`.

- **Creational:** Factory Method (`factory-method`), Abstract Factory (`abstract-factory`), Builder (`builder`), Prototype (`prototype`), Singleton (`singleton`).
- **Structural:** Adapter (`adapter`), Bridge (`bridge`), Composite (`composite`), Decorator (`decorator`), Facade (`facade`), Flyweight (`flyweight`), Proxy (`proxy`).
- **Behavioral:** Chain of Responsibility (`chain-of-responsibility`), Command (`command`), Iterator (`iterator`), Mediator (`mediator`), Memento (`memento`), Observer (`observer`), State (`state`), Strategy (`strategy`), Template Method (`template-method`), Visitor (`visitor`).

## Rules for a good recommendation

- **Show the coupling first.** Quote the import or call that creates it (`file:line`) and say which change would break because of it.
- **Name the direction after the refactor.** Say who depends on whom before and after (e.g. "reading → statistics" becomes "statistics → reading event").
- **Keep context boundaries.** Prefer events or ports over a context importing another context's service or repository. Importing another context's *domain types or ids* is acceptable.
- **No library does the pattern for us.** No DI containers, event-bus packages or state machines from npm; the course grades patterns written by us.
- **One pattern per problem.** Do not stack patterns. If a plain function, moving a method, or constructor injection removes the coupling, recommend that and say "no pattern needed".
- **Respect what exists.** Extend the existing Observer, Adapter, Strategy, Builder or Decorator before introducing a sibling pattern that does the same job.
- **Tests decide the seam.** A good seam lets a unit test replace the collaborator with an `InMemory*` or fake from `apps/backend/tests/helpers/` (or a mocked service on the frontend).

## Output format

```markdown
## Decoupling review: <scope>

### Coupling map
<5–10 lines: the most coupled modules (fan-in/fan-out numbers), the cross-context arrows found, and the biggest risk>

### Opportunities
| # | Priority | Pattern | Where (file:line) | Coupling removed |
|---|---|---|---|---|
| 1 | High | Observer | features/reading/status/reading-status-service.ts:42 | reading → statistics service call |

Priority: **High** (cross-context or framework coupling that a planned change will hit), **Medium** (fan-out or construction coupling inside one context), **Low** (optional, cleaner but not urgent), **Reject** (looked like a fit, but R7 says no: explain why).

### Details
For each opportunity:
- **Pattern:** <name> (<creational/structural/behavioral>), https://refactoring.guru/design-patterns/<slug>
- **Coupling today:** <the import/call and what change breaks it>
- **After:** <new dependency direction, 1–2 lines>
- **Sketch:** <10–25 lines of TypeScript or Vue using the project's real names>
- **Cost:** <new files/classes, tests to change>
- **Tests:** <which test proves the seam works>

### Already decoupled
<patterns in place that should be kept and can be cited in design.md §5>
```

Write in English. Cite real files and lines, use the project's real class names, and keep sketches short.
