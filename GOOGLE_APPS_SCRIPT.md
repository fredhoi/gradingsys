# Google Apps Script 試算表實時同步串接規格（`GOOGLE_APPS_SCRIPT.md`）

本文件說明如何將「多組別才藝比賽實時評分系統」串接至 Google Sheets，確保多組別評分明細與結算榜單能即時寫入對應分頁，並將各評分項、各評審總分、各項目均分與各項行政加分各自拆分為獨立欄位，同時完全符合核心規範第五節。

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
    "submittedAt": "2026-12-09T15:30:00.000Z",
    "groupName": "歌唱組",
    "judgeId": "Judge-01",
    "judgeCode": "Judge-01",
    "participantId": "A01",
    "participantNumber": "A01",
    "participantName": "王小明 / 3年2班",
    "performanceItem": "自彈自唱《晴天》",
    "scores": [
      { "name": "技巧", "score": 92, "weight": 40 },
      { "name": "創意", "score": 88, "weight": 30 },
      { "name": "台風", "score": 90, "weight": 30 }
    ],
    "criteriaBreakdown": {
      "[評分項] 技巧 (40%)": 92,
      "[評分項] 創意 (30%)": 88,
      "[評分項] 台風 (30%)": 90
    },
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
      "participantNumber": "A01",
      "participantName": "王小明 / 3年2班",
      "performanceItem": "自彈自唱《晴天》",
      "judgesBreakdown": "Judge-01: 90.2, Judge-02: 85.0, Judge-03: 94.5",
      "judgeScoresBreakdown": {
        "[評審] Judge-01": 90.2,
        "[評審] Judge-02": 85,
        "[評審] Judge-03": 94.5
      },
      "judgesAverage": 90.2,
      "criteriaAveragesBreakdown": {
        "[項目均分] 技巧": 90.67,
        "[項目均分] 創意": 89.33,
        "[項目均分] 台風": 89.44
      },
      "adminBonusTotal": 5,
      "adminBonusDetail": "團隊默契+3, 環保加分+2",
      "adminBonusesBreakdown": {
        "[行政加分] 團隊默契": 3,
        "[行政加分] 環保加分": 2
      },
      "overtimePenalty": 0,
      "finalAverage": 95.2,
      "rank": "冠軍",
      "awards": ["冠軍", "最具創意獎"],
      "award": "冠軍、最具創意獎"
    }
  ]
}
```

---

## 三、 Google Apps Script (`Code.gs`) 部署範本（動態獨立欄位版）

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
      var d = payload.data || {};
      var sheetName = d.groupName + "_評分明細";

      var criteriaBreakdown = d.criteriaBreakdown || {};
      if (Object.keys(criteriaBreakdown).length === 0 && Array.isArray(d.scores)) {
        d.scores.forEach(function (s) {
          criteriaBreakdown["[評分項] " + s.name + " (" + s.weight + "%)"] = s.score;
        });
      }

      var criteriaHeaders = Object.keys(criteriaBreakdown);
      var preferredHeaders = [
        "時間戳記",
        "比賽組別",
        "評審代號",
        "參賽編號",
        "姓名/班級",
        "表演項目"
      ].concat(criteriaHeaders).concat(["加權總分"]);

      var sheetInfo = ensureSheetHeaders(ss, sheetName, preferredHeaders);
      var sheet = sheetInfo.sheet;
      var headers = sheetInfo.headers;

      var rowMap = {
        "時間戳記": d.submittedAt ? new Date(d.submittedAt) : new Date(),
        "比賽組別": d.groupName || "",
        "評審代號": d.judgeCode || d.judgeId || "",
        "參賽編號": d.participantNumber || d.participantId || "",
        "姓名/班級": d.participantName || "",
        "表演項目": d.performanceItem || "",
        "加權總分": d.weightedTotal
      };

      criteriaHeaders.forEach(function (key) {
        rowMap[key] = criteriaBreakdown[key];
      });

      var rowValues = headers.map(function (h) {
        return rowMap.hasOwnProperty(h) && rowMap[h] !== undefined ? rowMap[h] : "";
      });
      sheet.appendRow(rowValues);

      return jsonResponse({ ok: true, sheet: sheetName });
    }

    if (payload.action === "settle_group") {
      var settleSheetName = payload.groupName + "_結算總表";
      var results = payload.results || [];

      var judgeKeys = collectOrderedKeys(results, "judgeScoresBreakdown");
      var criteriaAvgKeys = collectOrderedKeys(results, "criteriaAveragesBreakdown");
      var adminBonusKeys = collectOrderedKeys(results, "adminBonusesBreakdown");

      var settleHeaders = [
        "結算時間",
        "名次",
        "參賽編號",
        "姓名/班級",
        "表演項目"
      ]
        .concat(judgeKeys)
        .concat(["評審去極值均分"])
        .concat(criteriaAvgKeys)
        .concat(adminBonusKeys)
        .concat(["行政加分合計", "超時扣分", "最終總分", "獲獎紀錄"]);

      var settleSheet = ss.getSheetByName(settleSheetName);
      if (!settleSheet) {
        settleSheet = ss.insertSheet(settleSheetName);
      } else {
        settleSheet.clearContents();
      }

      var now = new Date();
      var rows = [settleHeaders];

      results.forEach(function (r) {
        var judgeMap = r.judgeScoresBreakdown || {};
        var critMap = r.criteriaAveragesBreakdown || {};
        var bonusMap = r.adminBonusesBreakdown || {};
        var awardText = r.award !== undefined ? r.award : (r.awards || []).join("、");

        var rowMap = {
          "結算時間": now,
          "名次": r.rank || "",
          "參賽編號": r.participantNumber || r.participantId || "",
          "姓名/班級": r.participantName || "",
          "表演項目": r.performanceItem || "",
          "評審去極值均分":
            r.judgesAverage !== null && r.judgesAverage !== undefined ? r.judgesAverage : "未評分",
          "行政加分合計": r.adminBonusTotal || 0,
          "超時扣分": r.overtimePenalty || 0,
          "最終總分":
            r.finalAverage !== null && r.finalAverage !== undefined ? r.finalAverage : "未評分",
          "獲獎紀錄": awardText
        };

        judgeKeys.forEach(function (k) {
          rowMap[k] = judgeMap.hasOwnProperty(k) ? judgeMap[k] : "";
        });
        criteriaAvgKeys.forEach(function (k) {
          rowMap[k] = critMap.hasOwnProperty(k) ? critMap[k] : "";
        });
        adminBonusKeys.forEach(function (k) {
          rowMap[k] = bonusMap.hasOwnProperty(k) ? bonusMap[k] : 0;
        });

        rows.push(
          settleHeaders.map(function (h) {
            return rowMap.hasOwnProperty(h) && rowMap[h] !== undefined ? rowMap[h] : "";
          })
        );
      });

      settleSheet.getRange(1, 1, rows.length, settleHeaders.length).setValues(rows);
      settleSheet.getRange(1, 1, 1, settleHeaders.length).setFontWeight("bold");

      return jsonResponse({ ok: true, sheet: settleSheetName, columns: settleHeaders.length });
    }

    return jsonResponse({ ok: false, error: "Unknown action: " + payload.action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function collectOrderedKeys(results, fieldName) {
  var seen = {};
  var keys = [];
  results.forEach(function (r) {
    var obj = r[fieldName] || {};
    Object.keys(obj).forEach(function (k) {
      if (!seen[k]) {
        seen[k] = true;
        keys.push(k);
      }
    });
  });
  return keys;
}

function ensureSheetHeaders(ss, name, preferredHeaders) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(preferredHeaders);
    sheet.getRange(1, 1, 1, preferredHeaders.length).setFontWeight("bold");
    return { sheet: sheet, headers: preferredHeaders.slice() };
  }

  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    sheet.appendRow(preferredHeaders);
    sheet.getRange(1, 1, 1, preferredHeaders.length).setFontWeight("bold");
    return { sheet: sheet, headers: preferredHeaders.slice() };
  }

  var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var seen = {};
  existingHeaders.forEach(function (h) {
    seen[String(h)] = true;
  });

  var added = false;
  preferredHeaders.forEach(function (h) {
    if (!seen[h]) {
      existingHeaders.push(h);
      seen[h] = true;
      added = true;
    }
  });

  if (added) {
    sheet.getRange(1, 1, 1, existingHeaders.length).setValues([existingHeaders]);
    sheet.getRange(1, 1, 1, existingHeaders.length).setFontWeight("bold");
  }

  return { sheet: sheet, headers: existingHeaders };
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
```

3. 點擊右上角 **部署 → 新增部署作業**（若曾部署過舊版請選擇 **管理部署作業 → 編輯 → 建立新版本**）：
   - 類型選擇 **網頁應用程式（Web App）**
   - 執行身分：**我（Me）**
   - 誰可以存取：**所有人（Anyone）**
4. 複製產生的 `/exec` 網址，貼回管理端「Google Apps Script Webhook URL」欄位並點擊「測試連線」即可。
