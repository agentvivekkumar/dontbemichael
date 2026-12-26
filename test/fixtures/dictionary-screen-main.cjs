'use strict';
// Electron main for dictionary-screen.electron.test.cjs: walks the dictionary's
// tab and the marked words, and reports what the page showed at each step.
// With DICT_SHOTS set to a folder, each step is saved there as a picture.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', path.join(process.argv[2], 'profile'));
app.on('window-all-closed', () => {});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) process.stderr.write(`[page] ${message}\n`); });
  const run = (js) => win.webContents.executeJavaScript(js);
  // The page's size, whatever the screen: GitHub's are smaller than 1280 x 800.
  const size = async (width, height) => {
    await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 0, mobile: false });
    for (let i = 0; await run('innerWidth') !== width; i++) { if (i > 80) throw new Error(`the page never became ${width} wide`); await wait(50); }
  };
  const steps = {};
  const step = async (name, ...js) => {
    for (const j of js) { await run(`dict.${j}; 0`); await wait(120); }
    await wait(80);
    steps[name] = { ...await run('dict.read()'), way: await run('dict.way()') };
    if (process.env.DICT_SHOTS) fs.writeFileSync(path.join(process.env.DICT_SHOTS, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  // A decision has been shown and the next entry is up, however slow the machine.
  let said = null;
  const nextUp = async () => {
    for (let i = 0; ; i++) {
      const now = await run("document.querySelector('[data-dict-last]')?.textContent ?? null");
      if (now && now !== said) { said = now; break; }
      if (i > 200) throw new Error(`no entry followed "${said}"`);
      await wait(50);
    }
    await wait(300);
  };
  try {
    await win.loadFile(path.join(process.argv[2], 'page.html'));
    win.webContents.debugger.attach('1.3');
    await size(1280, 800);
    for (let i = 0; i < 80 && (await run('dict.read()')).marks.length < 2; i++) await wait(100);
    if (process.argv[3] === 'once') {
      // Nothing approved yet, three entries seen in one piece of work each.
      await step('young', 'young()', 'open()');
      await step('book', "click('Handbook', '#tab .cth-dict-ways')");
      await step('first', "click('Read', '#tab .cth-dict-ready')");
      await step('nod', "click('Approve', 'side')");
      await nextUp();
      await step('raised', "second('o-ready')");
      await step('rejected', "click('Reject', 'side')", "type('Why not', 'Everyone says it', 'side')", "click('Reject', 'side')");
      await nextUp();
      await step('last');
      await step('dark', "theme('dark')");
      await step('light', "theme('light')", "click('Approve', 'side')");
      await nextUp();
      await step('done');
      await step('left', "click('Terms', '#tab nav')");
      fs.writeFileSync(path.join(process.argv[2], 'result.json'), JSON.stringify(steps));
      app.exit(0);
      return;
    }
    if (process.argv[3] === 'ways') {
      // The easy screens (section 6): an office from before them first.
      const go = (name) => `click('${name}', '#tab .cth-dict-ways')`;
      await step('old', 'open()');
      await step('oldWhen', go('What happens when'));
      await step('oldRules', go('House rules'));
      await step('oldBook', go('Handbook'));
      await step('ready', 'lines()', go('What happens when'));
      await step('check', "click('Check them', '#tab')");
      await step('checkBad', "click('Edit', '#tab .cth-dict-checkrow')", "type('In a few words', '', '#tab .cth-dict-checkrow')");
      await step('checkHeld', go('Handbook'));
      await step('checkFixed', "type('In a few words', 'Anyone who has paid us', '#tab .cth-dict-checkrow')");
      await step('when', "click('Approve all 7', '#tab')");
      await step('whenFind', "type('What happens when…', 'credit', '#tab')");
      await step('whenNothing', "type('What happens when…', 'zebra', '#tab')");
      await step('whenTopic', "type('What happens when…', '', '#tab')", "click('Money', '#tab .cth-dict-ways ~ div [role=group]')");
      await step('whenEntry', "click('A rush job is not paid yet', '#tab')");
      await step('entryLink', "click('Rush job', 'side')");
      await step('rules', go('House rules'));
      await step('rulesEntry', "click('Give a credit over $200', '#tab')");
      await step('book', go('Handbook'));
      await step('bookMoney', "click('Money', '#tab .cth-dict-book nav')");
      await step('bookEntry', "click('Goodwill credit', '#tab .cth-dict-right')");
      await step('bookFailed', "click('Close', 'side')", 'saveAs({ ok: false })', "click('Save as PDF', '#tab')");
      await step('bookClosed', 'saveAs({ ok: true, saved: false })', "click('Save as PDF', '#tab')");
      await step('bookSaved', 'saveAs({ ok: true, saved: true })', "click('Save as PDF', '#tab')");
      await step('all', go('All 71 entries'));
      for (const [name, tab] of [['darkWhen', 'What happens when'], ['darkRules', 'House rules'], ['darkBook', 'Handbook']]) await step(name, "theme('dark')", go(tab));
      await size(1024, 720);
      await step('smallBook', "theme('light')", "click('Money', '#tab .cth-dict-book nav')", "click('Goodwill credit', '#tab .cth-dict-right')");
      await step('smallWhen', go('What happens when'), "click('A job is running late', '#tab')");
      fs.writeFileSync(path.join(process.argv[2], 'result.json'), JSON.stringify(steps));
      app.exit(0);
      return;
    }
    // The marked words on a card.
    await step('card');
    await step('word', "click('goodwill credit', '#board')");
    await step('escape', "key('Escape')");
    await step('fixed', "click('goodwill credit', '#board')", "click('Edit', 'pop')", "type('Meaning', 'Money off the next invoice.', 'pop')", 'outside()', "click('Save', 'pop')");
    await step('unmarked', `click("Don't mark this word", 'pop')`);
    await step('undone', "click('Undo')");
    // Another word's click never takes the place of words being typed.
    await step('heldWord', "click('goodwill credit', '#board')", "click('Edit', 'pop')", "type('Meaning', 'Half typed', 'pop')", "click('customer', '#board')");
    await step('freeWord', "click('Cancel', 'pop')", "click('Edit', 'pop')", "click('customer', '#board')");
    await step('newest', "key('Escape')", "click('Look up a word', '.cth-titlebar-drag')");
    await step('lookLeft', "key('Escape')");
    await step('lookup', "click('Look up a word', '.cth-titlebar-drag')", "type('What do we mean by…', 'rush', '.cth-titlebar-drag')");
    await step('lookDown', "key('ArrowDown')");
    await step('looked', "key('ArrowUp')", "key('Enter')");
    await step('lookedLeft', "key('Escape')");
    // From another view, a click elsewhere closes it, and words being typed in a meaning stay.
    await step('lookAway', "view('tasks')", "click('Look up a word', '.cth-titlebar-drag')", 'outside()');
    await step('lookNothing', "click('Look up a word', '.cth-titlebar-drag')", "type('What do we mean by…', 'zebra', '.cth-titlebar-drag')");
    await step('lookEdit', "type('What do we mean by…', 'rush', '.cth-titlebar-drag')", "click('Rush job', '.cth-titlebar-drag ul')", "click('Edit', 'pop')", "type('Meaning', 'Half typed', 'pop')", "click('Look up a word', '.cth-titlebar-drag')");
    await step('lookTab', "click('Cancel', 'pop')", "key('Escape')", "click('Look up a word', '.cth-titlebar-drag')", "click('Open dictionary', '.cth-titlebar-drag')");
    await step('lookBack', "click('Close the dictionary')", "view('office')", "click('Look up a word', '.cth-titlebar-drag')", "click('Rush job', '.cth-titlebar-drag ul')");
    await step('opened', "click('Open in dictionary', 'pop')");
    // The whole screen.
    await step('list', "click('Close', 'side')");
    await step('search', "type('Search the dictionary', 'credit', '#tab')");
    await step('unused', "type('Search the dictionary', '', '#tab')", "click('In no rule', '#tab nav')");
    await step('customer', "click('In no rule', '#tab nav')", "click('Customer', '#tab [data-dict-list]')");
    await step('arrow', "key('ArrowDown')");
    await step('rule', "click('A goodwill credit over', 'side')");
    await step('refused', "fail('invalid')", "click('Add', '#tab .cth-dict-ways')", "click('Term', 'side')", "type('Name', 'Known contact', 'side')", "type('Meaning', 'Someone we have met', 'side')", "click('Save', 'side')");
    await step('added', 'fail(null)', "click('Save', 'side')");
    await step('picked', "click('Close', 'side')", "tick('Launch week')", "tick('Handover pack')");
    await step('merged', "click('Merge', '#tab .cth-dict-ways ~ div [role=group]')", "click('Handover pack', '#tab .cth-dict-ways ~ div [role=group]')");
    await step('retired', "click('Close', 'side')", "tick('Customer')", "tick('Rush job')", "click('Retire', '#tab .cth-dict-ways ~ div [role=group]')", "click('Retire', '#tab .cth-dict-ways ~ div [role=group]')");
    await step('kept', "view('office')", "view('dictionary')");
    // Words being typed stay until saved or cancelled; an untouched form lets go.
    await step('heldRow', "click('Goodwill credit', '#tab [data-dict-list]')", "click('Edit', 'side')", "type('Meaning', 'Half typed', 'side')", "click('Service 01', '#tab [data-dict-list]')");
    await step('heldRetire', "tick('Goodwill credit')", "click('Retire', '#tab .cth-dict-ways ~ div [role=group]')", "click('Retire', '#tab .cth-dict-ways ~ div [role=group]')");
    await step('heldMerge', "click('Cancel', '#tab .cth-dict-ways ~ div [role=group]')", "tick('Service 02')", "click('Merge', '#tab .cth-dict-ways ~ div [role=group]')", "click('Service 02', '#tab .cth-dict-ways ~ div [role=group]')");
    await step('freeRow', "click('Cancel', '#tab .cth-dict-ways ~ div [role=group]')", "click('Clear', '#tab .cth-dict-ways ~ div [role=group]')", "click('Cancel', 'side')", "click('Edit', 'side')", "click('Service 01', '#tab [data-dict-list]')");
    await step('heldAdd', "click('Add', '#tab .cth-dict-ways')", "type('Name', 'Site visit', 'side')", "click('Rules', '#tab nav')");
    await step('freeAdd', "click('Cancel', 'side')", "click('Rules', '#tab nav')");
    await step('backToTerms', "click('Terms', '#tab nav')");
    // Everything the owner still has to approve, one at a time, with the card's own buttons.
    await step('waitPill', 'propose()', "raise('batch', 'd-visit', 'd-rule1')");
    await step('waitList', "click('4 to approve', '#tab')");
    await step('waitHeld', "click('Edit', 'side')", "type('Meaning', 'Half typed', 'side')", "click('Skip for now', 'side')", "click('Terms', '#tab nav')");
    await step('waitRefused', "click('Cancel', 'side')", "fail('unknown')", "click('Approve', 'side')");
    // What was chosen shows where the buttons were, then the next one comes.
    await step('waitNod', 'fail(null)', "click('Approve', 'side')");
    await nextUp();
    await step('waitNext');
    await step('waitSkip', "click('Skip for now', 'side')");
    await step('waitReject', "click('Reject', 'side')", "type('Why not', 'Says the same as the other', 'side')", "click('Reject', 'side')");
    await nextUp();
    await step('waitRejected');
    await step('waitArrive', 'arrive()');
    await step('waitLeave', "click('Terms', '#tab nav')");
    await step('waitAsked', 'waiting()');
    for (const name of ['waitOne', 'waitTwo', 'waitDone']) { await run("dict.click('Approve', 'side'); 0"); await nextUp(); await step(name); }
    // Michael's card for entries decided before he raised it.
    await step('waitLate', "raise('late', 'd-lead', 'd-rule2')", "click('Terms', '#tab nav')");
    // One he raised for something the app knows nothing about still asks.
    await step('waitUnknown', "raise('odd', 'd-none')");
    // Every card says which department is asking.
    await step('people', 'people()', "view('office')");
    await step('peopleDark', "theme('dark')");
    await step('peopleBack', "theme('light')", "view('dictionary')");
    // Dark, then the smallest window with files open beside it.
    await step('dark', "theme('dark')", "click('Goodwill credit', '#tab [data-dict-list]')");
    await size(1024, 720);
    await step('small', "theme('light')", 'files(5)');
    await size(1280, 800); // the smallest the app allows (MIN_WIN)
    await step('smallLook', "click('Look up a word', '.cth-titlebar-drag')");
    await step('closed', "click('Close the dictionary')");
    // A file, not stdout: a long line can be cut off as the app exits.
    fs.writeFileSync(path.join(process.argv[2], 'result.json'), JSON.stringify(steps));
    app.exit(0);
  } catch (e) { process.stderr.write(`${Object.keys(steps).pop()}: ${String(e && e.stack || e)}`); app.exit(1); }
});
