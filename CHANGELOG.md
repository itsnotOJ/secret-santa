# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A cover for new organisers: a wrapped present with a "Start now" button on its gift tag.

### Changed

- The link for people whose message didn't open is now on the cover, and reads "Received a message?
  Open it here".

## [1.0.0] - 2026-12-08

The first release.

### Added

- Draws for 3 to 50 people, with an optional group name and optional gift hints for each person.
- Random matching in one loop, so nobody draws themselves.
- A private message for each person, sent from the phone's share sheet or copied, with a record of
  who has been sent theirs.
- Personal links that hold the match encrypted after the `#`, so it never reaches the server.
- A greeting before the match is shown, a "Hide it" button, and a screen for pasting the message if
  the link won't open.
- The draft and the draw saved on the organiser's phone only, with "Edit & reshuffle" and
  "New draw".
- Light and dark colours, reduced motion, screen reader and keyboard support, and a home-screen icon.

[Unreleased]: https://github.com/itsnotOJ/secret-santa/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/itsnotOJ/secret-santa/releases/tag/v1.0.0
