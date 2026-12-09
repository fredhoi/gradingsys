# Google Apps Script 試算表實時同步串接規格（`GOOGLE_APPS_SCRIPT.md`）

本文件說明如何將「多組別才藝比賽實時評分系統」串接至 Google Sheets，確保多組別評分明細與結算榜單能即時寫入對應分頁，並完全符合核心規範第五節。

---

## 一、 防 CORS 請求規範（極重要）

前端呼叫 Google Apps Script Web App URL 時，**必須**使用以下設定，嚴禁使用 `application/json`，否則會觸發瀏覽器 CORS `OPTIONS` 預檢請求並遭到 Google Apps Script 拒絕：

```ts
await fetch(webhookUrl, {
  method: "POST",
  headers: {
    "Content-Type": "text/plain;charset=utf-8",
  },
  body: JSON.stringify(payload),
});
```

---

## 二、 三種標準 JSON Payload 格式

所有送往 Webhook 的 JSON Payload 皆須包含 `action`，並於評分與結算時攜帶 `groupName` 以隔離多組別分頁：

### 1. 管理端測試連線（`test`）
```json
{
  "action": "test"
}
```

### 2. 評審送出單筆評分（`submit_score`）
```json
{
  "action": "submit_score",
  "data": {
    "groupName": "歌唱組",
    "judgeId": "Judge-01",
    "participantId": "A01",
    "participantName": "王小明 / 3年2班",
    "performanceItem": "自彈自唱《晴天》",
    "scores": [
      { "name": "技巧", "score": 92, "weight": 40 },
      { "name": "創意", "score": 88, "weight": 30 },
      { "name": "台風", "score": 90, "weight": 30 }
    ],
    "weightedTotal": 90.2
  }
}
```

### 3. 管理端觸發組別結算（`settle_group`）
```json
{
  "action": "settle_group",
  "groupName": "歌唱組",
  "results": [
    {
      "participantId": "A01",
      "participantName": "王小明 / 3年2班",
      "performanceItem": "自彈自唱《晴天》",
      "judgesBreakdown": "Judge-01: 90.2, Judge-02: 85.0, Judge-03: 94.5",
      "judgesAverage": 90.2,
      "adminBonusTotal": 5,
      "adminBonusDetail": "班級參與度+3, 環保加分+2",
      "overtimePenalty": -5,
      "finalAverage": 90.2,
      "rank": "冠軍",
      "awards": ["冠軍", "最具創意獎"]
    }
  ]
}
```

---

## 三、 Google Apps Script (`Code.gs`) 部署範本

1. 開啟目標 Google 試算表 → 點擊上方選單 **擴充功能 → Apps Script**。
2. 貼上以下程式碼並儲存：

```javascript
function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (payload.action === "test") {
      return jsonResponse({ ok: true, message: "Google Sheets Webhook 連線正常" });
    }

    if (payload.action === "submit_score") {
      var d = payload.data;
      var sheetName = d.groupName + "_評分明細";
      var sheet = getOrCreateSheet(ss, sheetName, [
        "時間戳記", "比賽組別", "評審代號", "參賽編號", "姓名/班級", "表演項目", "單項明細", "加權總分"
      ]);

      var detailText = (d.scores || [])
        .map(function (s) { return s.name + ":" + s.score + "(" + s.weight + "%)"; })
        .join(", ");

      sheet.appendRow([
        new Date(),
        d.groupName,
        d.judgeId,
        d.participantId,
        d.participantName,
        d.performanceItem,
        detailText,
        d.weightedTotal
      ]);

      return jsonResponse({ ok: true, sheet: sheetName });
    }

    if (payload.action === "settle_group") {
      var settleSheetName = payload.groupName + "_結算總表";
      var settleSheet = getOrCreateSheet(ss, settleSheetName, [
        "結算時間",
        "參賽編號",
        "姓名/班級",
        "表演項目",
        "各評審加權明細",
        "評審去極值均分",
        "行政加分合計",
        "行政加分明細",
        "超時扣分",
        "最終總分",
        "名次",
        "獲獎紀錄"
      ]);

      // 僅更新該組結算總表，不影響其他組別分頁
      if (settleSheet.getLastRow() > 1) {
        settleSheet.getRange(2, 1, settleSheet.getLastRow() - 1, 12).clearContent();
      }

      var now = new Date();
      (payload.results || []).forEach(function (r) {
        settleSheet.appendRow([
          now,
          r.participantId,
          r.participantName,
          r.performanceItem,
          r.judgesBreakdown,
          r.judgesAverage !== null && r.judgesAverage !== undefined ? r.judgesAverage : "未評分",
          r.adminBonusTotal || 0,
          r.adminBonusDetail || "",
          r.overtimePenalty || 0,
          r.finalAverage !== null && r.finalAverage !== undefined ? r.finalAverage : "未評分",
          r.rank,
          (r.awards || []).join("、")
        ]);
      });

      return jsonResponse({ ok: true, sheet: settleSheetName });
    }

    return jsonResponse({ ok: false, error: "Unknown action: " + payload.action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sheet;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
```

3. 點擊右上角 **部署 → 新增部署作業**：
   - 類型選擇 **網頁應用程式（Web App）**
   - 執行身分：**我（Me）**
   - 誰可以存取：**所有人（Anyone）**
4. 複製產生的 `/exec` 網址，貼回管理端「Google Apps Script Webhook URL」欄位並點擊「測試連線」即可。
