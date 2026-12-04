# Superpowers skill selection

The user requested sequential development, debugging after each task, and realistic testing. The existing design and implementation plan supplied the starting scope. The skills were selected by work type rather than invoking every workflow at once.

| Skill | Use in this project |
|---|---|
| using-superpowers | Read first to select the workflow. |
| brainstorming | Reviewed existing design and scope; no new product design or redundant approval loop. |
| writing-plans | Read the existing 14-task plan and reconciled interfaces before execution. |
| using-git-worktrees | Checked repository state. Fresh dedicated project folder had no existing repository or branch; initialized `feat/spine-inference` there. |
| executing-plans | Sequential implementation in this chat, with durable progress ledger. |
| test-driven-development | Failing tests before implementing each service component; meaningful regression tests for discovered failures. |
| systematic-debugging | Investigated actual model scores, geometry precision, download stall and Windows socketpair hang before fixes. |
| verification-before-completion | Full test suite at task gates; real CUDA tests, contract-stream checks, timed replay and browser interaction. |
| requesting-code-review | Independent review of completed implementation before final verification. |
| receiving-code-review | Verify findings against actual behavior, then reproduce/fix important issues. |
| finishing-a-development-branch | Preserve implementation branch and committed work; no external publication or merge. |
| subagent-driven-development | Not selected: task implementation stayed sequential in this chat. |
| dispatching-parallel-agents | Not selected: dependent service tasks did not benefit from parallel implementation. |
| writing-skills | Not applicable: no skill package is being created or edited. |
| diagnosing-superpowers | Not applicable: this is development, not a retrospective on a failed skills session. |

The final reviewer is the fresh reviewer required by executing-plans/requesting-code-review; it does not implement parallel product tasks. Computer-use guidance supports manual browser-style testing of the local test harness.
