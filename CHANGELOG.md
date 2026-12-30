# Changelog

## [0.5.5](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.5.4...@noslop/cli@0.5.5) (2026-12-30)

### Bug Fixes

- **review:** accept a reason that nobody would meet the failure
  ([#587](https://github.com/zgeoff/noslop/issues/587))
  ([835b3ad](https://github.com/zgeoff/noslop/commit/835b3ad157ca10504446cc14e0d166f83b828cd2))

## [0.5.4](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.5.3...@noslop/cli@0.5.4) (2026-12-30)

### Bug Fixes

- **deps:** lock minimatch past its cpu dos advisory
  ([0d42181](https://github.com/zgeoff/noslop/commit/0d4218101a26b42b667bb5d78dbebef730eef24f))

## [0.5.3](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.5.2...@noslop/cli@0.5.3) (2026-12-28)

### Bug Fixes

- run one git worktree command per repo at a time
  ([965bcc4](https://github.com/zgeoff/noslop/commit/965bcc49380e35247bb53c647e1a22b4aa7a58c0))

## [0.5.2](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.5.1...@noslop/cli@0.5.2) (2026-12-25)

### Bug Fixes

- **review:** close a finding when its change is taken back
  ([#570](https://github.com/zgeoff/noslop/issues/570))
  ([6062e7f](https://github.com/zgeoff/noslop/commit/6062e7faf031f66e877c195c4c57d03dd40093a2))

## [0.5.1](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.5.0...@noslop/cli@0.5.1) (2026-12-24)

### Bug Fixes

- **review:** weigh what a fix leaves before sending it back
  ([#566](https://github.com/zgeoff/noslop/issues/566))
  ([7de5bfc](https://github.com/zgeoff/noslop/commit/7de5bfcdf718e15664e7e3fd022fd3732b060efb))

## [0.5.0](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.41...@noslop/cli@0.5.0) (2026-12-23)

### ⚠ BREAKING CHANGES

- **review:** weigh each finding before a review posts it
  ([#562](https://github.com/zgeoff/noslop/issues/562))

### Features

- **review:** weigh each finding before a review posts it
  ([#562](https://github.com/zgeoff/noslop/issues/562))
  ([b38e652](https://github.com/zgeoff/noslop/commit/b38e6526543d7e08a957ad9e4ee608aab6018a14))

## [0.4.41](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.40...@noslop/cli@0.4.41) (2026-12-23)

### Features

- **review:** judge every answer and give reviews the repo vision
  ([#560](https://github.com/zgeoff/noslop/issues/560))
  ([68d1642](https://github.com/zgeoff/noslop/commit/68d16423ec2c5bfd123bbb65eea9f647324eec79))

## [0.4.40](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.39...@noslop/cli@0.4.40) (2026-12-22)

### Bug Fixes

- accept a deferral to a same-numbered pr in another repo
  ([#551](https://github.com/zgeoff/noslop/issues/551))
  ([7a267df](https://github.com/zgeoff/noslop/commit/7a267dfc48b65f9cba0665a496103f873f0cedfa))

## [0.4.39](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.38...@noslop/cli@0.4.39) (2026-12-22)

### Bug Fixes

- **findings:** stop one answer hiding another static finding
  ([#544](https://github.com/zgeoff/noslop/issues/544))
  ([8e5b33a](https://github.com/zgeoff/noslop/commit/8e5b33aba3280a20d1162bbc5a5ec78c1a2b7a2e))

## [0.4.38](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.37...@noslop/cli@0.4.38) (2026-12-22)

### Bug Fixes

- **static-stage:** report and route changes the checks missed
  ([#540](https://github.com/zgeoff/noslop/issues/540))
  ([3668986](https://github.com/zgeoff/noslop/commit/366898689a7141eb0ceda46946a499ff4990e38c))

## [0.4.37](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.36...@noslop/cli@0.4.37) (2026-12-22)

### Bug Fixes

- **cli:** fail noslop post when it skips unposted findings
  ([#543](https://github.com/zgeoff/noslop/issues/543))
  ([4b7f4e9](https://github.com/zgeoff/noslop/commit/4b7f4e910f81468505f4bec60e47e351ff43a97c))

## [0.4.36](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.35...@noslop/cli@0.4.36) (2026-12-22)

### Bug Fixes

- **codex:** ignore the reviewed head's own agent config
  ([#541](https://github.com/zgeoff/noslop/issues/541))
  ([beed9cb](https://github.com/zgeoff/noslop/commit/beed9cbd92abc721f882679ce515da1beded12fa))

## [0.4.35](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.34...@noslop/cli@0.4.35) (2026-12-22)

### Bug Fixes

- stop the check passing on work that no review read
  ([#542](https://github.com/zgeoff/noslop/issues/542))
  ([5cf7000](https://github.com/zgeoff/noslop/commit/5cf7000b805dc80890d4d481b2197e4b30c2c526))

## [0.4.34](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.33...@noslop/cli@0.4.34) (2026-12-22)

### Bug Fixes

- **runner:** stop new tasks when a task throws synchronously
  ([#536](https://github.com/zgeoff/noslop/issues/536))
  ([a5602a1](https://github.com/zgeoff/noslop/commit/a5602a126ea34a87e28f8efbf031c201a6c68f0e))

## [0.4.33](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.32...@noslop/cli@0.4.33) (2026-12-17)

### Bug Fixes

- **github:** read any reply that starts with fixed as fixed
  ([#511](https://github.com/zgeoff/noslop/issues/511))
  ([5ad5e78](https://github.com/zgeoff/noslop/commit/5ad5e78879f1d9821c40421dfc9317108bfdd758))

## [0.4.32](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.31...@noslop/cli@0.4.32) (2026-12-16)

### Features

- **github:** resolve noslop's review thread when it confirms a fix
  ([#502](https://github.com/zgeoff/noslop/issues/502))
  ([a043bae](https://github.com/zgeoff/noslop/commit/a043baef66674980cbb4693632ea5a50c7a9e6c5))

## [0.4.31](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.30...@noslop/cli@0.4.31) (2026-12-08)

### Bug Fixes

- **deps:** drop the duplicate @zgeoff/std entry from bun.lock
  ([#400](https://github.com/zgeoff/noslop/issues/400))
  ([b55f09f](https://github.com/zgeoff/noslop/commit/b55f09ff76d5fd2a0ea1c1777fc780ec3a77907f))
- **deps:** update cross-spawn to clear the audit
  ([#464](https://github.com/zgeoff/noslop/issues/464))
  ([ac84186](https://github.com/zgeoff/noslop/commit/ac84186b5544c0a38a8e2017a74eab959b573b4b))
- **deps:** update cross-spawn to fix advisories
  ([#463](https://github.com/zgeoff/noslop/issues/463))
  ([87c4f25](https://github.com/zgeoff/noslop/commit/87c4f25a39c37a5e1fcf847960ab3f0063b347d3))
- **github:** accept text after the sha of a fixed reply
  ([#345](https://github.com/zgeoff/noslop/issues/345))
  ([f57f3ab](https://github.com/zgeoff/noslop/commit/f57f3abb5ca2996d00740817da3acf4de700bd5c))
- **instructions:** skip code-block and link-only lines in the repeated-rule check
  ([#371](https://github.com/zgeoff/noslop/issues/371))
  ([caf8ce5](https://github.com/zgeoff/noslop/commit/caf8ce5ecf3076030ac91c48eb0ddb207cc6496a))

## [0.4.30](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.29...@noslop/cli@0.4.30) (2026-11-17)

### Features

- **lenses:** name the code-style comments section in the naming lens
  ([#310](https://github.com/zgeoff/noslop/issues/310))
  ([484c852](https://github.com/zgeoff/noslop/commit/484c8525b2c77146b0b2fbb23cd0fcdb6c248dba))

### Bug Fixes

- **cli:** name the config files verify reads through outside links
  ([#335](https://github.com/zgeoff/noslop/issues/335))
  ([9517d50](https://github.com/zgeoff/noslop/commit/9517d50d96b910d413cd31255c6b8f56cb9a8c1c))
- **github:** follow symlinks in files read through the contents api
  ([#329](https://github.com/zgeoff/noslop/issues/329))
  ([9c1220e](https://github.com/zgeoff/noslop/commit/9c1220eb006428c717fcc7b3f122be5803c8af80))
- **scripts:** publish zod as a peer dependency from a fixed floor
  ([#337](https://github.com/zgeoff/noslop/issues/337))
  ([38bc74d](https://github.com/zgeoff/noslop/commit/38bc74d64649adb2228730f6c6d90f86e7cf4cfe))

## [0.4.29](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.28...@noslop/cli@0.4.29) (2026-11-07)

### Features

- **github:** pass the check when no finding is open
  ([#280](https://github.com/zgeoff/noslop/issues/280))
  ([20eb5fe](https://github.com/zgeoff/noslop/commit/20eb5fedbe6366ec6aa012230e344903f4061538))
- **lenses:** check seeding against the rules file's seeding rule
  ([#278](https://github.com/zgeoff/noslop/issues/278))
  ([badcb4a](https://github.com/zgeoff/noslop/commit/badcb4a541803a1d7a1688dcb9206db92da5f15a))

### Bug Fixes

- **lenses:** cite the rules file's own section names
  ([#279](https://github.com/zgeoff/noslop/issues/279))
  ([a8f0e7e](https://github.com/zgeoff/noslop/commit/a8f0e7ec2cc90868f2265e69f16e7ee33c604241))

## [0.4.28](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.27...@noslop/cli@0.4.28) (2026-11-07)

### Features

- **config:** let a synced-file finding take a tracker-key deferral
  ([#249](https://github.com/zgeoff/noslop/issues/249))
  ([4f74fb9](https://github.com/zgeoff/noslop/commit/4f74fb93d91e5fbcb798bddc64cbb43cefb83532))

### Bug Fixes

- **codex:** give the codex error text in a failed call's reason
  ([#263](https://github.com/zgeoff/noslop/issues/263))
  ([2dc37b1](https://github.com/zgeoff/noslop/commit/2dc37b18d5abfcde30689214df82da6ed19d3c7b))
- **github:** post a recorded finding whose own review never posted it
  ([#262](https://github.com/zgeoff/noslop/issues/262))
  ([dba8f3d](https://github.com/zgeoff/noslop/commit/dba8f3d0685a43bf2477e98d607b8ac8fed2008d))
- **static-stage:** compare a format-only hunk per change run
  ([#270](https://github.com/zgeoff/noslop/issues/270))
  ([13694d3](https://github.com/zgeoff/noslop/commit/13694d3a2e87cdfde4269e194c0c7a4a380891b1))

## [0.4.27](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.26...@noslop/cli@0.4.27) (2026-11-06)

### Bug Fixes

- **github:** record the dispositions each review round reads
  ([#242](https://github.com/zgeoff/noslop/issues/242))
  ([ce407ba](https://github.com/zgeoff/noslop/commit/ce407bad931506f4381fa7efc5bf5ccd3f6c8707))

## [0.4.26](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.25...@noslop/cli@0.4.26) (2026-10-31)

### Bug Fixes

- **review:** give a finding and its repeat one fix-check verdict
  ([#186](https://github.com/zgeoff/noslop/issues/186))
  ([3b2119b](https://github.com/zgeoff/noslop/commit/3b2119b3e28a1b3bee3527171620ff7bc779bb06))

## [0.4.25](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.24...@noslop/cli@0.4.25) (2026-10-30)

### Bug Fixes

- **static-stage:** read a route test name with a $ as one path
  ([#169](https://github.com/zgeoff/noslop/issues/169))
  ([873a14b](https://github.com/zgeoff/noslop/commit/873a14bd5d1aca2caf8598e87b38b803eeef0848))

## [0.4.24](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.23...@noslop/cli@0.4.24) (2026-10-29)

### Features

- answer each finding of a folded comment on its own line
  ([#161](https://github.com/zgeoff/noslop/issues/161))
  ([d7bceed](https://github.com/zgeoff/noslop/commit/d7bceed68f82f7d5041b7aabe7924e2436fafad0))

### Bug Fixes

- run the skill-gate hook with bun --no-install
  ([#156](https://github.com/zgeoff/noslop/issues/156))
  ([3fd9df2](https://github.com/zgeoff/noslop/commit/3fd9df2182c1d0e7dd7d9100fc2ccc9b1e519eb8))

## [0.4.23](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.22...@noslop/cli@0.4.23) (2026-10-28)

### Bug Fixes

- **github:** fold like findings and post the check through rate limits
  ([#152](https://github.com/zgeoff/noslop/issues/152))
  ([8a60842](https://github.com/zgeoff/noslop/commit/8a608423f7afd0d148257b464b02c9835a24af7a))

## [0.4.22](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.21...@noslop/cli@0.4.22) (2026-10-26)

### Features

- **github:** list a fixed answer the fix check could not judge
  ([#144](https://github.com/zgeoff/noslop/issues/144))
  ([94acb51](https://github.com/zgeoff/noslop/commit/94acb51f0b72d612974f04d8e1a9018b21cf911d))

## [0.4.21](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.20...@noslop/cli@0.4.21) (2026-10-24)

### Bug Fixes

- **lenses:** route dropped catch blocks and name only the lenses a review runs
  ([#139](https://github.com/zgeoff/noslop/issues/139))
  ([d469b7f](https://github.com/zgeoff/noslop/commit/d469b7f7c795fefd9492d433d6349f37c00a4945))

## [0.4.20](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.19...@noslop/cli@0.4.20) (2026-10-24)

### Bug Fixes

- **github:** keep a fixed answer open until a fix call reads its commit
  ([#135](https://github.com/zgeoff/noslop/issues/135))
  ([5465807](https://github.com/zgeoff/noslop/commit/5465807a86047d147d4f62fa1cb374f1e50530aa))

## [0.4.19](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.18...@noslop/cli@0.4.19) (2026-10-23)

### Features

- **eval:** score a lens a case expects to stay silent
  ([#128](https://github.com/zgeoff/noslop/issues/128))
  ([41bec71](https://github.com/zgeoff/noslop/commit/41bec713dee227ae1aa407ff3159f8717446e958))

## [0.4.18](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.17...@noslop/cli@0.4.18) (2026-10-22)

### Bug Fixes

- **github:** retry a server error on the summary and the check run
  ([#122](https://github.com/zgeoff/noslop/issues/122))
  ([4fd0f25](https://github.com/zgeoff/noslop/commit/4fd0f25507f8a40731e139fa7109354f850733bc))
- **review:** judge a fixed &lt;sha&gt; answer from its commit's files
  ([#126](https://github.com/zgeoff/noslop/issues/126))
  ([93945eb](https://github.com/zgeoff/noslop/commit/93945ebaa84a8a91c1a0dff13a9f07991c4d4d12))

## [0.4.17](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.16...@noslop/cli@0.4.17) (2026-10-21)

### Bug Fixes

- **github:** keep a fixed answer whose fix the latest review never read
  ([#120](https://github.com/zgeoff/noslop/issues/120))
  ([9aff06c](https://github.com/zgeoff/noslop/commit/9aff06ccfc817e0fd6baa72a5602c04aa186d700))

## [0.4.16](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.15...@noslop/cli@0.4.16) (2026-10-21)

### Bug Fixes

- **github:** list a finding as open when the check refuses its answer
  ([#118](https://github.com/zgeoff/noslop/issues/118))
  ([ad9cd79](https://github.com/zgeoff/noslop/commit/ad9cd79609a80538bb0444a3ad7c48ea35e7ed22))

## [0.4.15](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.14...@noslop/cli@0.4.15) (2026-10-21)

### Features

- **review:** review only the files whose patch changed since a review
  ([#115](https://github.com/zgeoff/noslop/issues/115))
  ([17b57d6](https://github.com/zgeoff/noslop/commit/17b57d65c1cb6cd4529544edf0134bdc5baae5b9))
- **review:** run only fix calls under --fixes-only, with no refusals
  ([#107](https://github.com/zgeoff/noslop/issues/107))
  ([29bdd08](https://github.com/zgeoff/noslop/commit/29bdd08622043cc549d42a2a262b6dac5b693a1c))

### Bug Fixes

- **review:** give the fix call the pull request's title and body
  ([#110](https://github.com/zgeoff/noslop/issues/110))
  ([7d6bfde](https://github.com/zgeoff/noslop/commit/7d6bfdeaece8972cc65ecd757b890294126a5734))
- **static-stage:** ask for hostile inputs only on a changed check body
  ([#106](https://github.com/zgeoff/noslop/issues/106))
  ([4bc5221](https://github.com/zgeoff/noslop/commit/4bc522128c8c406edc54477c471f339e1a6bf9bf))
- **static-stage:** count only claimed edits to a test file at the head
  ([#103](https://github.com/zgeoff/noslop/issues/103))
  ([4823781](https://github.com/zgeoff/noslop/commit/48237813d2bb69cc858ce454ef8996001feb92ee))

## [0.4.14](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.13...@noslop/cli@0.4.14) (2026-10-21)

### Features

- **review:** confirm a fix only through a fix call's verdict
  ([#104](https://github.com/zgeoff/noslop/issues/104))
  ([ba51b48](https://github.com/zgeoff/noslop/commit/ba51b48648297c597317214fd8781b365728b6d9))

### Bug Fixes

- **static-stage:** stop false findings on test files the body names
  ([#101](https://github.com/zgeoff/noslop/issues/101))
  ([64467dc](https://github.com/zgeoff/noslop/commit/64467dc8663c8e208497eeffee18dc1f98a5d185))

## [0.4.13](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.12...@noslop/cli@0.4.13) (2026-10-21)

### Features

- judge a fixed answer at the pull request's head
  ([#100](https://github.com/zgeoff/noslop/issues/100))
  ([3c4448f](https://github.com/zgeoff/noslop/commit/3c4448f36eb44a847142303a5026a148303dc312))
- key the review on the pull request's net change
  ([#97](https://github.com/zgeoff/noslop/issues/97))
  ([8d5675c](https://github.com/zgeoff/noslop/commit/8d5675c5e9204a32d754a0b6cff0e92df5f6a149))

### Bug Fixes

- **static-stage:** skip the synced-copy check on a sync author's pr
  ([#98](https://github.com/zgeoff/noslop/issues/98))
  ([14ea4e5](https://github.com/zgeoff/noslop/commit/14ea4e5ae2fe4ae5de7f72bc7f6add4bd2ea48e5))

## [0.4.12](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.11...@noslop/cli@0.4.12) (2026-10-21)

### Bug Fixes

- **geo-1588:** check a fixed answer whose commit landed in a lower layer
  ([#83](https://github.com/zgeoff/noslop/issues/83))
  ([122ffe5](https://github.com/zgeoff/noslop/commit/122ffe5ba5ad5a5393834217bae2e5cc46c8cd22))
- **geo-1593:** map a stacked pr past a lower layer's squash
  ([#84](https://github.com/zgeoff/noslop/issues/84))
  ([aaf7059](https://github.com/zgeoff/noslop/commit/aaf7059bc7e2dee5788a3540830498adeb67b3e0))

## [0.4.11](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.10...@noslop/cli@0.4.11) (2026-10-20)

### Features

- **geo-1579:** flag a new script that nothing runs again
  ([#78](https://github.com/zgeoff/noslop/issues/78))
  ([6be9df4](https://github.com/zgeoff/noslop/commit/6be9df4b93ae7072d5e9278d96cba79813a28e6a))

### Bug Fixes

- **geo-1588:** judge a fixed answer on its commit's whole patch
  ([#81](https://github.com/zgeoff/noslop/issues/81))
  ([e98bdb0](https://github.com/zgeoff/noslop/commit/e98bdb01cb33cf979024aa08d440b44442129d80))

## [0.4.10](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.9...@noslop/cli@0.4.10) (2026-10-20)

### Features

- **geo-1557:** check a pull request read-only with the job's token
  ([#75](https://github.com/zgeoff/noslop/issues/75))
  ([0ac66dd](https://github.com/zgeoff/noslop/commit/0ac66dd85c63afe790bd66b586718e69c261d577))

### Bug Fixes

- **geo-1558:** load a pull request's config from its base branch tip
  ([#73](https://github.com/zgeoff/noslop/issues/73))
  ([0d4d3bc](https://github.com/zgeoff/noslop/commit/0d4d3bc85c8526e10f6d1d603968ebd5d272f45d))
- **geo-1573:** judge a late fix whose heads a rebase rewrote
  ([#77](https://github.com/zgeoff/noslop/issues/77))
  ([8104c9f](https://github.com/zgeoff/noslop/commit/8104c9fa4b9d8701f9c415eb3e8f04907a953b8c))
- **geo-1580:** warn once per missing rules file, skip unlinked ones
  ([#79](https://github.com/zgeoff/noslop/issues/79))
  ([9ed7438](https://github.com/zgeoff/noslop/commit/9ed743830087f368c7ad8c236645eaa66eb34308))

## [0.4.9](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.8...@noslop/cli@0.4.9) (2026-10-20)

### Features

- **geo-1421:** point the rule lenses at the rules file
  ([#63](https://github.com/zgeoff/noslop/issues/63))
  ([8060cc1](https://github.com/zgeoff/noslop/commit/8060cc1ec29b7b6e1420508f12ebc85fb293d722))
- **geo-1528:** reopen re-reported fixes and link comments by pr
  ([#65](https://github.com/zgeoff/noslop/issues/65))
  ([320d599](https://github.com/zgeoff/noslop/commit/320d5999b4f1f522ca88dae127a0022eec2a7a0c))
- **geo-1556:** read github with a token, trust the app the config names
  ([#71](https://github.com/zgeoff/noslop/issues/71))
  ([c302a79](https://github.com/zgeoff/noslop/commit/c302a79474d44113de9134d422d5d2b4c867b985))

### Bug Fixes

- **geo-1532:** refuse a newer store schema and name a lost review record
  ([#70](https://github.com/zgeoff/noslop/issues/70))
  ([0b12232](https://github.com/zgeoff/noslop/commit/0b12232185d36a2028ef9f70c9330af95849954c))

## [0.4.8](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.7...@noslop/cli@0.4.8) (2026-10-20)

### Features

- **geo-1551:** carry a review onto a clean rebase under --fixes-only
  ([#64](https://github.com/zgeoff/noslop/issues/64))
  ([46b0533](https://github.com/zgeoff/noslop/commit/46b0533c20e9ee082cd772521eea445ea6497ade))

## [0.4.7](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.6...@noslop/cli@0.4.7) (2026-10-20)

### Features

- **geo-1296:** add a findings-by-pr store query ([#60](https://github.com/zgeoff/noslop/issues/60))
  ([c83ca97](https://github.com/zgeoff/noslop/commit/c83ca9772b4c09fb97e3acb9648e29594e3b1b38))
- **geo-1480:** confirm a static fix in a fixes-only run
  ([#61](https://github.com/zgeoff/noslop/issues/61))
  ([8ae8ba2](https://github.com/zgeoff/noslop/commit/8ae8ba288c2624e06b96de0d34c63bb6eb284934))

## [0.4.6](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.5...@noslop/cli@0.4.6) (2026-10-20)

### Features

- **geo-1438:** narrow the naming lens to promises lint cannot check
  ([#57](https://github.com/zgeoff/noslop/issues/57))
  ([5acac9f](https://github.com/zgeoff/noslop/commit/5acac9f4b145329512876e5a2f1c33183d416ac1))

### Bug Fixes

- **geo-1500:** refuse a fixes-only run with no fixed answer to check
  ([#58](https://github.com/zgeoff/noslop/issues/58))
  ([3238eca](https://github.com/zgeoff/noslop/commit/3238eca35247368e85144f0d698c326d0f0b42da))

## [0.4.5](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.4...@noslop/cli@0.4.5) (2026-10-20)

### Features

- **geo-1501:** check a merge's conflict resolution in a fixes-only run
  ([#54](https://github.com/zgeoff/noslop/issues/54))
  ([67db079](https://github.com/zgeoff/noslop/commit/67db079e5e33bfd923b184ccd91f12b53c2cec14))

## [0.4.4](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.3...@noslop/cli@0.4.4) (2026-10-20)

### Features

- **geo-1490:** map a rebased reviewed head for a fixes-only run
  ([#52](https://github.com/zgeoff/noslop/issues/52))
  ([4071fd4](https://github.com/zgeoff/noslop/commit/4071fd441ca341eebcec6ad57b1b7174a0a0c174))

## [0.4.3](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.2...@noslop/cli@0.4.3) (2026-10-20)

### Features

- **geo-1515:** match a p1 or security finding by its own id alone
  ([#50](https://github.com/zgeoff/noslop/issues/50))
  ([a243dd8](https://github.com/zgeoff/noslop/commit/a243dd86d9e8e8cf60c50e654af3860cb0cf6467))

## [0.4.2](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.1...@noslop/cli@0.4.2) (2026-10-19)

### Features

- **geo-1419:** drop a finding that matches one answered not-a-defect
  ([#48](https://github.com/zgeoff/noslop/issues/48))
  ([3f4a026](https://github.com/zgeoff/noslop/commit/3f4a0260a446c893538e12e0ee0c528e48b5a8f2))

## [0.4.1](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.4.0...@noslop/cli@0.4.1) (2026-10-19)

### Features

- **geo-1372:** count a fixed commit that changes any file of the pr
  ([#45](https://github.com/zgeoff/noslop/issues/45))
  ([d744906](https://github.com/zgeoff/noslop/commit/d7449068e9bf3aa62676ee97dc0035346fff60dc))

## [0.4.0](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.3.0...@noslop/cli@0.4.0) (2026-10-19)

### ⚠ BREAKING CHANGES

- **geo-1369:** the review result gains the notReviewedByLens list, and its version moves to 7.
- **geo-1294:** a review.json whose rules entry lists skip no longer loads, and the JSON output of
  noslop config drops its warnings key.

### Features

- **geo-1294:** reject a skip list on a rules file
  ([#33](https://github.com/zgeoff/noslop/issues/33))
  ([0da2767](https://github.com/zgeoff/noslop/commit/0da2767d8ceea0005bfa72f4a332be797506c3c0))
- **geo-1344:** replay an eval case as a re-review of a push
  ([#34](https://github.com/zgeoff/noslop/issues/34))
  ([67f525b](https://github.com/zgeoff/noslop/commit/67f525b998fce4b888ca18f4bae96e05328e19dc))
- **geo-1433:** add a design lens from a pull request's second review on
  ([#40](https://github.com/zgeoff/noslop/issues/40))
  ([bc29fe4](https://github.com/zgeoff/noslop/commit/bc29fe48eec08f5f1a201b1889ac125699b20743))
- **geo-1461:** report each new cast disable comment and any claim
  ([#43](https://github.com/zgeoff/noslop/issues/43))
  ([9e6c271](https://github.com/zgeoff/noslop/commit/9e6c2712e05ec4038fb0bdf0b05f0ca46ae984d1))
- **geo-1477:** add a fixes-only run that checks each fixed answer
  ([#44](https://github.com/zgeoff/noslop/issues/44))
  ([8a9716f](https://github.com/zgeoff/noslop/commit/8a9716f50e9b71f03b2d5a9e5ea34b098303c6c0))

### Bug Fixes

- **geo-1343:** skip a synced caller that only moves its workflow ref
  ([#32](https://github.com/zgeoff/noslop/issues/32))
  ([bc6285b](https://github.com/zgeoff/noslop/commit/bc6285ba50ec80b505993f68db6d4b2716a65c59))
- **geo-1361:** count a fixed sha that a rebase rewrote
  ([#31](https://github.com/zgeoff/noslop/issues/31))
  ([1aa0f3c](https://github.com/zgeoff/noslop/commit/1aa0f3c68ec2d09e0e1988653b7df7fd923d38e2))
- **geo-1369:** confirm no fix through a lens that left out the file
  ([#41](https://github.com/zgeoff/noslop/issues/41))
  ([4508bec](https://github.com/zgeoff/noslop/commit/4508bec3e2f01ca8631e812441e00e6ddf9d67a4))
- **geo-1394:** review only the pr's own files after a merge from main
  ([#36](https://github.com/zgeoff/noslop/issues/36))
  ([12931ff](https://github.com/zgeoff/noslop/commit/12931fff5193e526ae03ff536263e67a6f503a54))
- **github:** keep a later summary when an earlier post is retried
  ([#37](https://github.com/zgeoff/noslop/issues/37))
  ([aebde36](https://github.com/zgeoff/noslop/commit/aebde360a9f4d269f785394b4aeb468fe8752baa))

## [0.3.0](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.2.1...@noslop/cli@0.3.0) (2026-10-18)

### ⚠ BREAKING CHANGES

- **review:** the review result gains the notReviewed list, and its version moves to 6.

### Features

- **cli:** fail the check when no review covers the head
  ([#18](https://github.com/zgeoff/noslop/issues/18))
  ([2f1fd59](https://github.com/zgeoff/noslop/commit/2f1fd59edc825567d3e32289d6599bbcd84be9c0))
- **cli:** post a verified review result as the app
  ([#17](https://github.com/zgeoff/noslop/issues/17))
  ([bbaf38b](https://github.com/zgeoff/noslop/commit/bbaf38bdd85378d379d68838edb67ab9d2929e7a))
- **cli:** verify a review result against its pull request
  ([#16](https://github.com/zgeoff/noslop/issues/16))
  ([eb666d2](https://github.com/zgeoff/noslop/commit/eb666d23cdc2a60b9e21ebcb0e4c915dda2c273b))
- **review:** split a call over the prompt limit by file
  ([#15](https://github.com/zgeoff/noslop/issues/15))
  ([9092b87](https://github.com/zgeoff/noslop/commit/9092b87c5cd117cfe38ddd9a7829993083a13954))

### Bug Fixes

- **review:** leave the description unjudged on a re-review
  ([#13](https://github.com/zgeoff/noslop/issues/13))
  ([b390191](https://github.com/zgeoff/noslop/commit/b39019141b9150c329f535f986297820885a75b5))

## [0.2.1](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.2.0...@noslop/cli@0.2.1) (2026-10-18)

### Features

- **cli:** export the review contract with its declarations
  ([492cd40](https://github.com/zgeoff/noslop/commit/492cd4002500b4d98c5874c81d87ac2cf80cab07))

## [0.2.0](https://github.com/zgeoff/noslop/compare/@noslop/cli@0.1.0...@noslop/cli@0.2.0) (2026-10-18)

### ⚠ BREAKING CHANGES

- **config:** a review from before this version never matches the config hash of a review from after
  it, in the findings store or the eval.

### Features

- **cli:** review a change under the config of its base commit
  ([28c540c](https://github.com/zgeoff/noslop/commit/28c540c43bf4f8cb23806ea974bdd297e4374932))
- **cli:** take the linked issue from --issue-file
  ([d5ab301](https://github.com/zgeoff/noslop/commit/d5ab301b8eb803453ee1bfac5c20839b2e432565))

### Bug Fixes

- **config:** hash local rules paths relative to the repo
  ([7e2f671](https://github.com/zgeoff/noslop/commit/7e2f6711349afbfb356a3497838f3206f84e800d))
- **config:** mark the config hash change as breaking
  ([59e734f](https://github.com/zgeoff/noslop/commit/59e734ff6aea2b5c82275c15dcce63b48821d9a8))
- **testing:** keep a git hook's repo out of test repos
  ([440fb84](https://github.com/zgeoff/noslop/commit/440fb84e512d329aeef70507ca1d3f2cb46d1ef5))
