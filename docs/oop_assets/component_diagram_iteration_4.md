# Component diagram (iteration 4)

Mermaid source of [`component_diagram_iteration_4.png`](component_diagram_iteration_4.png). Each box is a bounded context (a folder in [`apps/backend/src/features/`](../../apps/backend/src/features/)). Every HTTP request passes through the auth middleware, so all contexts are drawn inside it instead of an arrow to each one. All links are UML dependencies (dashed arrows); the ones labelled «event» are domain events. Green components are new or changed. The group invite and group membership services work on any group, so they point to both the book club and the book challenge services with the same labels; when a reader joins, the book club also listens for the «event» MemberJoined to add the round's book to their library. Every service stores its data in the Supabase Postgres database; those arrows are left out so the diagram stays readable. The changes from iteration 3 are listed in [`design.md`](../design.md#35-iteration-4).

```mermaid
---
config:
  themeCSS: ".flowchart-link { stroke-dasharray: 6 4 !important; }"
---
flowchart TB
    FE["App frontend"]
    AUTH["Authentication service"]
    BUCKET[/"Storage buckets"/]
    OL["Open Library API"]

    subgraph MW["Auth middleware"]
        subgraph BOOK["Book"]
            BM["Books management service"]
            CAT["Book catalogue"]
            MOD["Book moderation"]
        end
        subgraph READING["Reading"]
            RST["Reading status service"]
            RS["Reading session service"]
        end
        subgraph LIBRARY["Library"]
            LO["Library organisation service"]
        end
        subgraph REVIEW["Review"]
            FB["Feedback service"]
        end
        subgraph GROUPS["Groups"]
            GMS["Group membership service"]
            GI["Group invite service"]
            BCH["Book challenge service"]
            BC["Book club service"]
            BR["Book requests service"]
            CH["Chat service"]
        end
        subgraph SOCIAL["Social"]
            SL["Social links service"]
            FRN["Friends reading now"]
            ACT["Friends' activity feed"]
        end
        subgraph EXPLORE["Explore"]
            EX["Explore service"]
            REC["For you recommendations"]
        end
        subgraph STATS["Statistics"]
            ST["Streak service"]
        end
        subgraph USER["User"]
            UM["Users management service"]
        end
        subgraph IMG["Image upload"]
            IU["Image uploads"]
        end
    end

    FE -. "authentication" .-> AUTH
    FE -. "HTTP requests" .-> MW
    FE -. "live chat events" .-> CH
    FE -. "upload with a signed ticket" .-> BUCKET

    BM -. "find missing books" .-> CAT
    BM -. "«event» BookAddedManually" .-> MOD
    MOD -. "ISBN lookup" .-> CAT
    CAT -. "search" .-> OL
    BM -. "manual book cover" .-> IU

    RS -. "start page, put in progress" .-> RST
    RS -. "«event» SessionCompleted" .-> RST
    RS -. "«event» SessionCompleted" .-> ST
    RST -. "«event» ProgressRecorded" .-> ST
    RST -. "page count" .-> BM

    LO -. "only books in the library" .-> RST
    FB -. "book being reviewed" .-> BM
    FB -. "profile visibility" .-> UM

    GI -. "only friends" .-> SL
    GI -. "invitee profile" .-> UM
    GI -. "«event» MemberJoined" .-> CH
    GI -. "invite friends" .-> BC
    GI -. "invite friends" .-> BCH
    GMS -. "«event» MemberJoined" .-> CH
    GMS -. "join and leave" .-> BC
    GMS -. "join and leave" .-> BCH
    BCH -. "«event» GroupEvent" .-> CH
    BC -. "«event» GroupEvent" .-> CH
    BCH -. "minutes and pages" .-> RS
    BCH -. "finished books" .-> RST
    BCH -. "approved books" .-> BR
    BC -. "member progress" .-> RST
    BR -. "reader-added book" .-> BM
    CH -. "pictures" .-> IU

    SL -. "friend profiles" .-> UM
    FRN -. "friends" .-> SL
    FRN -. "running sessions" .-> RS
    ACT -. "friends" .-> SL

    EX -. "books" .-> BM
    EX -. "most read" .-> RS
    REC -. "subjects and genres" .-> BM
    REC -. "reader's taste" .-> RST

    ST -. "timezone" .-> UM
    UM -. "profile photo" .-> IU
    IU -. "store images" .-> BUCKET

    classDef changed fill:#e6f4ea,stroke:#2e7d32
    class MOD,RST,ST,IU,CAT,FRN,ACT,REC,BR,GMS,BCH,CH,UM changed
    style MW fill:#fdf6e3,stroke:#432818,stroke-width:2px
```
