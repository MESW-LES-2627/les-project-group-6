# Component diagram (iteration 4)

Mermaid source of [`component_diagram_iteration_4.png`](component_diagram_iteration_4.png). Each box is a bounded context (a folder in [`apps/backend/src/features/`](../../apps/backend/src/features/)). Green components are new or changed, and thick arrows are domain events. Every service stores its data in the Supabase Postgres database; those arrows are left out so the diagram stays readable. The changes from iteration 3 are listed in [`design.md`](../design.md#35-iteration-4).

```mermaid
flowchart TB
    FE["App frontend<br/>(Vue SPA, API facade)"]
    AUTH["Authentication service<br/>(Supabase auth)"]
    MW["Auth middleware<br/>(ApiBuilder, one step per context)"]
    BUCKET[/"Storage buckets<br/>covers, chat media, avatars"/]
    OL["Open Library API<br/>(external)"]

    subgraph BOOK["Book"]
        BM["Books management service<br/>(search, add, genres)"]
        CAT["Book catalogue<br/>(Open Library adapter + 1 h cache)"]
        MOD["Book moderation<br/>(automatic checks, admin queue)"]
    end
    subgraph READING["Reading"]
        RST["Reading status service<br/>(library entry, auto-finish)"]
        RS["Reading session service<br/>(start, continue, finish)"]
    end
    subgraph LIBRARY["Library"]
        LO["Library organisation service<br/>(folders, tags, library page)"]
    end
    subgraph REVIEW["Review"]
        FB["Feedback service<br/>(reviews)"]
    end
    subgraph GROUPS["Groups"]
        GMS["Group membership service<br/>(join public group, leave, cover)"]
        GI["Group invite service"]
        BCH["Book challenge service<br/>(minutes, pages, books)"]
        BC["Book club service"]
        BR["Book requests service<br/>(reader-added books)"]
        CH["Chat service<br/>(messages, pictures, announcer)"]
    end
    subgraph SOCIAL["Social"]
        SL["Social links service<br/>(friends)"]
        FRN["Friends reading now"]
        ACT["Friends' activity feed"]
    end
    subgraph EXPLORE["Explore"]
        EX["Explore service<br/>(trending, most read)"]
        REC["For you recommendations"]
    end
    subgraph STATS["Statistics"]
        ST["Streak service"]
    end
    subgraph USER["User"]
        UM["Users management service<br/>(profile, bio, visibility)"]
    end
    subgraph IMG["Image upload"]
        IU["Image uploads<br/>(signed tickets)"]
    end

    FE -. "Authentication" .-> AUTH
    FE -. "HTTP requests" .-> MW
    FE -. "live chat events<br/>(Socket.IO)" .-> CH
    FE -. "upload with a<br/>signed ticket" .-> BUCKET

    MW -.-> BOOK
    MW -.-> READING
    MW -.-> LIBRARY
    MW -.-> REVIEW
    MW -.-> GROUPS
    MW -.-> SOCIAL
    MW -.-> EXPLORE
    MW -.-> STATS
    MW -.-> USER

    BM -. "find missing books" .-> CAT
    BM == "BookAddedManually" ==> MOD
    MOD -. "ISBN lookup" .-> CAT
    CAT -. "search" .-> OL
    BM -. "manual book cover" .-> IU

    RS -. "start page,<br/>put in progress" .-> RST
    RS == "SessionCompleted" ==> RST
    RS == "SessionCompleted" ==> ST
    RST == "ProgressRecorded" ==> ST
    RST -. "page count" .-> BM

    LO -. "only books<br/>in the library" .-> RST
    FB -. "book being reviewed" .-> BM
    FB -. "profile visibility" .-> UM

    GI -. "only friends" .-> SL
    GI -. "invitee profile" .-> UM
    GI == "MemberJoined" ==> CH
    GI == "MemberJoined" ==> BC
    GMS == "MemberJoined" ==> CH
    BCH == "GroupEvent" ==> CH
    BC == "GroupEvent" ==> CH
    BCH -. "minutes and pages<br/>(ReadingActivityQuery)" .-> RS
    BCH -. "finished books<br/>(ReadingProgressQuery)" .-> RST
    BCH -. "approved books" .-> BR
    BC -. "member progress" .-> RST
    BR -. "reader-added book" .-> BM
    CH -. "pictures" .-> IU
    GMS -. "group cover" .-> IU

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
```
