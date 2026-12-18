# Scan tools

These four node tools are used by the nightly scan and in chat. The working copies live in the notes folder under scan_tools. This folder holds the same files so they are versioned. After a change here, copy them to the notes folder again.

* waiver-wire.js lists every free agent and waiver player in the last scan, injured ones included, with injury news, return date, minutes and value for the season, 30, 14 and 7 days, last season, depth spot and teammates out
* teammate-split.js shows a player with and without each teammate, counting only games both played for his current team
* player-dossier.js prints season, 30, 14 and 7 day lines, the game log, depth and news for named players
* rebuild-pages.js rebuilds tonight's scan pages from last night's pages plus the changed lines, matched on line type, checksum and a second hash

They read the project data folder and change nothing, except rebuild-pages.js build, which writes the page files it is told to write. None of them holds any text from ESPN, RotoWire or Josh Lloyd.
