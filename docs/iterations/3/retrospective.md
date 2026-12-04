# Retrospective — Iteration 3

**Bookmarked, Group 6**

**21 November to 4 December 2026**

## What went well

- We ran a team QA session and used it to identify parts of the interface that needed improvement. We turned the findings into stories and concrete acceptance checks for the reading room, chat and leaderboard.
- We verified the reading-progress fix against staging. A session ending on page 130 still showed page 130 in Library and Book Details after a reload.
- The sprint improved the flows we had built in Iteration 2 while making room for database cleanup, test repair and design documentation.

## What went wrong

- We did not finish all the original stories. We closed 17 of 24 and delivered one additional story (#226). The team identified unfinished scope as the main issue in the retrospective.

## Open work

| Issues | Follow-up |
| :--- | :--- |
| #179–#181 | Check what group approval work remains after #178. Review catalogue approval and AI moderation separately. |
| #185, #199, #200 | Decide whether the friends list, reading pet and in-app notifications fit Iteration 4. |
| #190 | Verify that finishing a reading session updates the page-ranked leaderboard end to end before closing the story. |
| #228 | Size automatic session timeout, which was added during the sprint. |

[Sprint board](https://github.com/orgs/MESW-LES-2627/projects/23/views/11)

## Effort points

The proposed total for team review is **92 points**, including 79 across 18 completed stories and 13 for technical work. We used the team’s Fibonacci scale after delivery. This comes to 18.4 points per person across five teammates, compared with about 17 in Iteration 2. The work differed between iterations, and the estimates were made at different times.

| Points each | Completed stories | Subtotal |
| ---: | :--- | ---: |
| 13 | #178 | 13 |
| 8 | #191 | 8 |
| 5 | #182, #184, #187, #189, #193, #201 | 30 |
| 3 | #183, #188, #192, #194, #195, #197, #198, #226 | 24 |
| 2 | #186, #196 | 4 |
| | **Story total** | **79** |

The 13 technical points cover schema cleanup and its formatting fix (5), E2E repair (3), design documentation (3), and the before-and-after review workflow (2). The #189 estimate includes sub-issues #206 and #207.

## Action points

1. At Iteration 4 planning, agree on the stories we can commit to, who will own each one, and its effort estimate. Confirm which unfinished stories carry over.
2. Keep a team QA pass in the sprint. Record each issue with a concrete acceptance check while the findings are fresh.
3. Before merging an API response change, run the integration tests that assert that response.
4. Review adding a migration step for the shared E2E database so its schema matches the code under test.

[Iteration 3 log](https://github.com/MESW-LES-2627/les-project-group-6/blob/iter-3/docs/iterations/3/log.md)
