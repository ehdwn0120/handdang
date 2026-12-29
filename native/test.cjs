// 가상 폰에서 앱을 눌러 봄: node native/test.cjs <시험용 apk> <스토어용 apk>. 웹은 localhost:5190 에 떠 있어야 함
const { _android } = require("playwright");
const { execFileSync, execSync } = require("child_process");
const P = "com.handdang.app", A = P + "/.MainActivity", wait = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => { try { return execFileSync("adb", a, { encoding: "utf8", maxBuffer: 5e7 }); } catch (e) { return String(e.stdout) + e.stderr; } };
const sh = (c) => adb("shell", c);
let bad = 0;
const ok = (n, c, x) => { if (!c) bad++; console.log(c ? "OK  " : "FAIL", n, c ? "" : JSON.stringify(x ?? "")); };
const shot = (n) => { execSync(`adb exec-out screencap -p > /tmp/${n}.png && convert /tmp/${n}.png -resize 320x -quality 60 /tmp/${n}.jpg`); console.log(`IMG:${n}:${execSync(`base64 -w0 /tmp/${n}.jpg`)}:IMG`); };
const top = () => sh("dumpsys activity activities").split("\n").filter((l) => /ResumedActivity/.test(l)).join(" ");
const until = async (f, n = 20) => { for (let i = 0; i < n; i++) { if (await f()) return true; await wait(500); } return false; };
const home = async () => { sh(`am start -n ${A}`); await until(() => top().includes(P)); await wait(500); };

(async () => {
  adb("reverse", "tcp:5190", "tcp:5190");
  console.log(adb("install", "-r", process.argv[2])); adb("logcat", "-c");
  // 허락 창이 다른 시험을 가리지 않게 먼저 허락해 두고, 창은 끝에서 따로 봄
  const allow = () => { for (const g of ["COARSE", "FINE"]) sh(`pm grant ${P} android.permission.ACCESS_${g}_LOCATION`); }; allow();
  sh("settings put secure immersive_mode_confirmations confirmed");
  sh(`am start -W -n ${A}`); shot("splash");
  const ver = +(/Current WebView package.*?([0-9]+)\.[0-9]+\./.exec(sh("dumpsys webviewupdate"))?.[1] ?? 0); console.log("웹뷰", ver);
  if (ver < 111) { // 화면 부품이 오래된 폰: 멈추지 않고 업데이트 안내
    await wait(8000); shot("old"); ok("멈춤 없음", top().includes(P) && !/FATAL EXCEPTION/.test(adb("logcat", "-d", "-b", "crash")), top() + adb("logcat", "-d", "-b", "crash").slice(0, 3000));
    console.log("끝. 실패", bad); process.exit(bad ? 1 : 0);
  }
  const [dev] = await _android.devices();
  const p = await (await dev.webView({ pkg: P }, { timeout: 60000 })).page();
  p.setDefaultTimeout(15000);
  await until(() => p.evaluate(() => !!document.querySelector("#root")?.children.length).catch(() => false), 60);
  console.log("웹 화면 부품", await p.evaluate(() => navigator.userAgent)); await wait(5000); shot("first");
  ok("앱으로 알아봄", await p.evaluate(() => window.Capacitor?.isNativePlatform() && !!window.Capacitor.nativePromise));
  ok("설치 안내 없음", !(await p.evaluate(() => /홈 화면에|설치하/.test(document.body.innerText))));
  const box = await p.evaluate(() => { const e = document.createElement("div"); e.style.cssText = "position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)"; document.body.append(e); const c = getComputedStyle(e), r = [c.paddingTop, c.paddingBottom, innerHeight, screen.height]; e.remove(); return r; });
  console.log("화면 여백", JSON.stringify(box));
  // 진짜 손가락처럼 누름. 옛 웹뷰에서는 화면이 시계 줄 아래에서 시작함
  const tap = async (sel) => { const [x, y, d] = await p.evaluate((q) => { const b = document.querySelector(q).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, devicePixelRatio]; }, sel); sh(`input tap ${Math.round(x * d)} ${Math.round((y + (box[0] === "0px" ? 24 : 0)) * d)}`); };

  const hash = () => p.evaluate(() => location.hash);
  await p.evaluate(() => { localStorage.setItem("handdang-tutorial", "1"); }); const start = await hash();
  await tap(".tabs button:nth-child(3)"); await wait(1500); const there = await hash();
  sh("input keyevent 4"); await wait(1500);
  ok("뒤로 버튼은 앞 화면으로", there !== start && (await hash()) === start && top().includes(P), [start, there, await hash(), top()]);
  sh("input keyevent 4"); await wait(1500); ok("첫 화면에서 뒤로는 나가기", !top().includes(P), top()); await home(); ok("다시 열면 하던 그대로", (await hash()) === start);

  await p.evaluate(() => { navigator.share({ text: "우리 가족 지도", url: "https://ehdwn0120.github.io/handdang/" }).then(() => { window.t1 = 1; }, (e) => { window.t1 = String(e); }); });
  ok("글 공유 창", await until(() => /Chooser|Resolver/.test(top())), top()); await wait(1500); shot("share"); sh("input keyevent 4"); await wait(800);
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwAEAAH/iZk9HQAAAABJRU5ErkJggg==";
  await home();
  await p.evaluate((b) => { const f = new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "땅.png", { type: "image/png" }); navigator.share({ files: [f] }).then(() => { window.t2 = 1; }, (e) => { window.t2 = String(e); }); }, png);
  ok("사진 공유 창", await until(() => /Chooser|Resolver/.test(top())), [top(), await p.evaluate(() => window.t2)]); sh("input keyevent 4"); await wait(800);
  await home();
  const save = (type, name) => p.evaluate(([type, name, b]) => window.Capacitor.nativePromise("Phone", "save", { type, name, data: b }).then((r) => JSON.stringify(r), String), [type, name, png]);
  ok("사진첩 저장", /saved":true/.test(await save("image/png", "handdang-test.png")) && /handdang-test/.test(sh("ls /sdcard/Pictures/한땅한땅")), sh("ls -R /sdcard/Pictures"));
  // 앱 화면에서 직접: 설정 → 파일로 내보내기
  await p.evaluate(() => { location.hash = "#/r/KR?tab=settings"; }); await wait(1500); shot("settings");
  ok("파일 저장", /saved":true/.test(await save("application/json", "handdang-test.json")) && /handdang-test/.test(sh("ls /sdcard/Download/한땅한땅")), sh("ls -R /sdcard/Download"));

  const open = async (n, url, re) => { await home(); await p.evaluate((u) => { const a = document.createElement("a"); a.href = u; a.target = "_blank"; a.rel = "noopener"; document.body.append(a); a.click(); a.remove(); }, url); ok(n, await until(() => { const t = top(); return !t.includes(P) && re.test(t); }), top()); sh("input keyevent 3"); await wait(700); };
  await open("전화 걸기", "tel:0212345678", /dial|contacts|phone/i);
  await open("다른 누리집은 브라우저로", "https://example.com/", /chrome|browser|webview|Resolver/i);
  await open("앱이 없으면 대신 열 주소로", "intent://x#Intent;scheme=nmap;package=com.none.app;S.browser_fallback_url=https%3A%2F%2Fexample.com;end", /chrome|browser|webview|Resolver/i);
  await home();
  ok("화면은 그대로", (await p.evaluate(() => location.origin)) === "http://localhost:5190");

  // 전체 화면 (유튜브와 같은 길)
  await p.evaluate(() => { const b = document.createElement("button"); b.id = "fs"; b.textContent = "전체"; b.style.cssText = "position:fixed;inset:200px 50px auto;height:120px;z-index:99999"; b.onclick = () => b.requestFullscreen(); document.body.append(b); });
  await tap("#fs"); await wait(2000);
  ok("전체 화면", await p.evaluate(() => !!document.fullscreenElement)); sh("input keyevent 4"); await wait(1500);
  ok("뒤로 누르면 전체 화면만 닫힘", (await p.evaluate(() => !document.fullscreenElement)) && top().includes(P)); await p.evaluate(() => document.querySelector("#fs").remove());

  // 지금 위치
  // 가상 폰에는 와이파이 위치가 없어서 시험용 위치를 넣어 줌
  const at = () => { for (const g of ["gps", "network"]) sh(`cmd location providers set-test-provider-location ${g} --location 37.5,127.0 --accuracy 20`); };
  sh("cmd location set-location-enabled true; appops set com.android.shell android:mock_location allow"); for (const g of ["gps", "network"]) console.log("위치 준비", g, sh(`cmd location providers add-test-provider ${g}; cmd location providers set-test-provider-enabled ${g} true`)); at();
  await p.evaluate(() => { window.g = ""; navigator.geolocation.getCurrentPosition((x) => { window.g = "ok " + x.coords.latitude; }, (e) => { window.g = "err " + e.code + e.message; }, { timeout: 25000, enableHighAccuracy: true }); });
  for (let i = 0; i < 12 && !(await p.evaluate(() => window.g)); i++) { at(); await wait(2000); }
  ok("허락 뒤 지금 위치", /^ok 37/.test(await p.evaluate(() => window.g)), await p.evaluate(() => window.g));

  const known = await p.evaluate(() => window.Capacitor.nativePromise("Phone", "place", {}).then((r) => JSON.stringify(r), String));
  ok("폰이 이미 아는 위치", /"lat":37/.test(known), known);

  // 사진 고르기
  await home(); await p.evaluate(() => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.multiple = true; i.id = "pick"; i.style.cssText = "position:fixed;inset:200px 50px auto;height:120px;z-index:99999"; document.body.append(i); });
  await tap("#pick");
  ok("사진 고르는 창", await until(() => !top().includes(P)), top()); sh("input keyevent 4"); await wait(1000);

  // 초대 주소로 열기 (켜져 있을 때, 꺼져 있을 때)
  await home(); sh(`am start -n ${A} -a android.intent.action.VIEW -d "http://localhost:5190/?team=hot"`);
  ok("켜져 있을 때 받은 주소", await until(() => p.evaluate(() => location.search === "?team=hot" || performance.getEntriesByType("navigation")[0].name.includes("team=hot")).catch(() => false)));
  // 웹의 '앱으로 열기'(intent 주소)와 같은 부름. 시험용은 서명이 달라 폰이 링크를 확인하지 못한 상태인데도 열려야 함
  console.log(sh(`pm get-app-links ${P}`)); sh("input keyevent 3"); await wait(1500); sh(`am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d "https://ehdwn0120.github.io/handdang/?noapp-test=1" -p ${P}`);
  ok("설정이 꺼져 있어도 앱으로 열기", await until(() => top().includes(P)), top());
  ok("멈춤 없음", !/FATAL EXCEPTION/.test(adb("logcat", "-d", "-b", "crash")), adb("logcat", "-d", "-b", "crash").slice(0, 3000));
  await dev.close();

  // 알림: 구글 서버가 보낸 것처럼 넣어 줌 (가상 폰은 관리자 권한이 있어서 됨)
  adb("root"); await wait(2500); adb("wait-for-device"); adb("reverse", "tcp:5190", "tcp:5190");
  const ring = (tag, url) => sh(`am broadcast -a com.google.android.c2dm.intent.RECEIVE -n ${P}/com.google.firebase.iid.FirebaseInstanceIdReceiver --es google.message_id ${tag} --es from 1 --es title "김가네 팀" --es body "나비 님이 완주군 여행을 남겼어요 🐾" --es tag ${tag} --es url '${url}'`);
  const noti = () => sh("dumpsys notification --noredact").split("NotificationRecord(").filter((x) => x.includes("pkg=" + P));
  if (+sh("getprop ro.build.version.sdk") >= 33) sh(`pm grant ${P} android.permission.POST_NOTIFICATIONS`);
  console.log(ring("n1", "?team=f&open=trip-one")); ok("알림이 뜸", await until(() => noti().some((x) => x.includes("완주군"))), sh("dumpsys notification --noredact").slice(0, 1500));
  sh("cmd statusbar expand-notifications"); await wait(1500); shot("noti"); sh("cmd statusbar collapse"); await wait(800);

  // 알림을 눌러 꺼져 있던 앱을 켬
  sh(`am force-stop ${P}`); await wait(3000); sh(`am start -W -n ${A} -a android.intent.action.VIEW -d 'https://ehdwn0120.github.io/handdang/?team=f&open=trip-one'`); await wait(6000);
  const p1 = await (await (await _android.devices())[0].webView({ pkg: P }, { timeout: 60000 })).page();
  ok("꺼져 있을 때 누른 알림", await until(() => p1.evaluate(() => performance.getEntriesByType("navigation")[0].name).then((u) => u.includes("open=trip-one")).catch(() => false)), p1.url());

  await p1.evaluate(() => { window.openTrip = (q) => { window.got = q; }; });
  sh(`am start -n ${A} -a android.intent.action.VIEW -d 'https://ehdwn0120.github.io/handdang/?team=f&open=trip-two'`);
  ok("켜져 있을 때 누른 알림은 하던 화면에서", await until(() => p1.evaluate(() => window.got === "team=f&open=trip-two").catch(() => false)), p1.url());

  // 처음 켠 폰: 위치를 물어봄
  sh(`pm clear ${P}`); await wait(3000); /* 지우는 일이 끝나기 전에 켜면 새로 켠 앱까지 꺼짐 */ sh(`am start -W -n ${A}`); await wait(5000);
  const p2 = await (await (await _android.devices())[0].webView({ pkg: P }, { timeout: 60000 })).page();
  await p2.evaluate(() => { navigator.geolocation.getCurrentPosition(() => {}, () => {}); });
  ok("위치 허락 창", await until(() => /permission/i.test(top())), top()); await wait(1000); shot("where");

  if (+sh("getprop ro.build.version.sdk") >= 33) {
    sh("input keyevent 4"); await wait(1000); await home();
    ok("알림을 아는 앱", await p2.evaluate(() => window.Capacitor.PluginHeaders.find((x) => x.name === "Phone").methods.some((m) => m.name === "push")));
    ok("허락 전에는 번호표 없음", (await p2.evaluate(() => window.Capacitor.nativePromise("Phone", "push", { ask: false }).then((r) => JSON.stringify(r?.token ?? null), String))) === "null");
    await p2.evaluate(() => { void window.Capacitor.nativePromise("Phone", "push", { ask: true }).catch(() => {}); });
    ok("알림 허락 창", await until(() => /permission/i.test(top())), top()); await wait(1000); shot("ask");
  }

  // 인터넷도 저장된 화면도 없을 때
  sh(`pm clear ${P}`); adb("reverse", "--remove-all"); sh(`am start -W -n ${A}`); await wait(6000); shot("offline");

  // 스토어용: 실제 주소로 켜지는지
  adb("uninstall", P); console.log(adb("install", "-r", process.argv[3])); await wait(3000); console.log(sh(`am start -W -n ${A}`)); await wait(20000); shot("store");
  ok("스토어용도 켜짐", top().includes(P), top()); ok("스토어용 멈춤 없음", !/FATAL EXCEPTION/.test(adb("logcat", "-d", "-b", "crash")), adb("logcat", "-d", "-b", "crash").slice(0, 3000));
  console.log("끝. 실패", bad); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("FAIL", e); shot("error"); console.log(top(), adb("logcat", "-d", "-b", "crash").slice(0, 3000), adb("logcat", "-d", "-b", "system,events").split("\n").filter((l) => l.includes(P) && /Force|Kill|died|am_|wm_|START/.test(l)).slice(-30).join("\n")); process.exit(1); });
