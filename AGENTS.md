# 躲貓貓發布與多人測試

使用者有兩台電腦可能同時更新遊戲。每次開始前檢查工作區、`git fetch origin main`，比對 HEAD、遠端與公開首頁的 build-version。在最新版本上整合，保留另一台電腦的修改。

- 除非使用者另有指示，完成遊戲程式修改並通過相關測試後，直接依下列流程發布到 GitHub Pages，確認正式網站更新後回報版號與網址。
- 每次上架都要核對版本。更新 index.html、wifi-sw.js 及 finale.html 的版本後執行 `node tools/update-assets.cjs --check`，並重跑受影響的測試。
- 提交後、推送前執行 `node tools/check-release.cjs before`，通過後只用一般快轉推送。若遠端前進或拒絕推送，請先整合、重新選版本和測試，不可強制推送。
- 等 GitHub Pages 部署完成後執行 `node tools/check-release.cjs after`。確認公開內容、版本及遠端提交一致。家用多人伺服器另外核對。
- 影響多人模式時執行 `node tests/multiplayer.cjs`。以 8 個獨立頁面比較房主和加入者在正常、單人變慢、房主限速與恢復直連的情況下，位置和血量同步的 P95、比分一致性。更新大廳語音另測 `node tests/voice.cjs`。報告需區分模擬網路、實際連線和手機 FPS。
- 一般修改只測受影響的功能。需要驗證幀率時只測 60 FPS。
