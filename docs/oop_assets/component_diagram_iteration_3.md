# Component diagram (iteration 3)

Mermaid source of [`component_diagram_iteration_3.png`](component_diagram_iteration_3.png). It keeps the iteration 2 style and shows the responsibilities added during iteration 3 in green. The changes from iteration 2 are listed in [`design.md`](../design.md#34-iteration-3).

```mermaid
---
config:
  layout: elk
  elk:
    nodePlacementStrategy: NETWORK_SIMPLEX
  flowchart:
    curve: linear
---
flowchart LR
    FE["App frontend<br/>(Vue SPA static site)"]
    AUTH["Authentication service<br/>(Supabase auth)"]
    MW["Auth middleware<br/>(Supabase auth provider)"]
    DB[("Supabase DB<br/>postgres")]
    BUCKET[/"Asset bucket"/]
    OL["Open Library API<br/>(external)"]

    BM["Books management service<br/>(books, library, add from library)"]
    FB["Feedback service"]
    LO["Library organisation service<br/>(folders, tags)"]
    SE["Search engine service"]
    EX["Explore service"]
    ST["Statistics service<br/>(stats, badges, achievements)"]
    GMS["Group membership service<br/>(members, leave)"]
    GI["Group invite service<br/>(invite, pending list, accept/decline)"]
    CH["Chat service<br/>(send, edit, delete, push)"]
    SL["Social links service"]
    UM["Users management service"]
    RS["Reading session service<br/>(start, continue, finish)"]
    BC["Book club service"]
    BCH["Book challenge service"]

    FE -. "Authentication" .-> AUTH
    FE -. "HTTP requests" .-> MW
    FE -. "live chat events<br/>(Socket.IO)" .-> CH
    AUTH -. "Check/Create user credentials" .-> DB

    MW -.-> BM
    MW -.-> GMS
    MW -.-> GI
    MW -.-> UM
    MW -.-> SE
    MW -.-> EX
    MW -.-> ST
    MW -.-> LO
    MW -.-> FB
    MW -.-> RS
    MW -.-> CH
    MW -.-> SL
    MW -.-> BC
    MW -.-> BCH

    BM -. "create/read/search books<br/>add a book from the library" .-> DB
    BM -. "find missing books" .-> OL
    FB -. "book being reviewed" .-> BM
    FB -. "create/update/read/delete<br/>book comments and reviews" .-> DB
    LO -. "organise books<br/>in the library" .-> BM

    SE -. "search books" .-> BM
    SE -. "search users" .-> UM
    EX -. "trending and<br/>most read books" .-> BM
    EX -. "most read" .-> RS

    RS -. "store/restore<br/>active session" .-> DB
    ST -. "reading stats" .-> RS
    ST -. "streaks, badges<br/>and achievements" .-> UM

    CH -. "store messages<br/>and edits" .-> DB
    CH -. "store assets" .-> BUCKET
    GMS -. "add/remove members" .-> DB
    GI -. "invite friends<br/>list pending invites" .-> DB
    GI -. "only friends" .-> SL
    GI -. "invitee profile" .-> UM
    GI -. "member joined" .-> CH
    GI -. "member joined:<br/>add book to library" .-> BC
    SL -. "load friends profile" .-> UM
    UM -. "updated/read/delete users" .-> DB

    BC -. "propose book" .-> BM
    BC -. "have reading session" .-> RS
    BCH -. "have reading session" .-> RS
    BC -. "have chat" .-> CH
    BCH -. "have chat" .-> CH
    BC -. "reuse membership" .-> GMS
    BCH -. "reuse membership" .-> GMS

    classDef changed fill:#e6f4ea,stroke:#2e7d32
    class GI,GMS,CH,RS,BM changed
    linkStyle default stroke-dasharray:6 4
```
