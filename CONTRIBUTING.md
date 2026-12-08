# Contributing

Thanks for your interest in ASCIIForge. It is a personal project, built and
reviewed by one maintainer, so it works a little differently from most open
source repos.

## Community games: pull requests welcome

You can submit your own game made with the engine. It goes in its own folder,
`community/<your-game-id>/`, and appears in the
[community gallery](https://arnurb.github.io/ASCIIForge/examples/community.html)
once the maintainer has played it, reviewed the code and merged it.

- Start from the starter kit in `community/letterfall/` and follow
  [community/README.md](community/README.md).
- Title the pull request `Community game: <title>` and use the
  [community game template](.github/PULL_REQUEST_TEMPLATE/community-game.md)
  (add `?template=community-game.md` to the new pull request URL).
- Change only files in your game's folder. A check fails the pull request
  otherwise.
- By submitting you license your game under the MIT License, like the rest of
  the repository, and confirm it is your own work.

Not every game will be accepted, and the maintainer may ask for changes. Games
can be removed later if they break or turn out to break the rules.

## Other pull requests

**Unsolicited pull requests are closed without review**, including ones
opened by AI agents or bots. This covers everything outside `community/`: the
engine, the site, the editor and the built-in games. This is not a judgment of
the change: there is simply no time to review, test and maintain outside code.

If you want to help, open an issue first and describe the idea. If the
maintainer asks for a PR in that issue, link the issue in your PR.

Forks are welcome. The engine is MIT licensed, so feel free to build your own
games on it.

## Issues

Bug reports and ideas are welcome as issues. For a bug, include:

- the page or game (for example `examples/play.html?d=pong`)
- your browser and OS
- what you did, what you expected and what happened
- a screenshot if it is visual

Please do not file security problems as public issues: see
[SECURITY.md](SECURITY.md).
