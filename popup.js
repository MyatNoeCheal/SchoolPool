/* Notifications, messages and school search results open as a pop-up card over the map. Load after parent.js. */
(function () {
  function pop(title, body) {
    const shell = document.querySelector('.shell'); if (!shell) return;
    if (shell.classList.contains('nomap')) {
      shell.classList.remove('nomap');
      const b = document.getElementById('mapToggle'); if (b) b.textContent = 'Hide map';
      setTimeout(() => { if (map) map.invalidateSize(); }, 50);
    }
    let p = document.getElementById('mapPop');
    if (!p) { p = document.createElement('div'); p.id = 'mapPop'; shell.appendChild(p); }
    p.innerHTML = `<div class="pop-card" role="dialog" aria-label="${esc(title.replace(/<[^>]*>/g, ''))}">
      <div class="row"><h3>${title}</h3><button class="pop-x" aria-label="Close" onclick="closePop()">×</button></div>
      <div class="pop-body">${body}</div></div>`;
  }
  window.showPop = pop;
  window.closePop = () => { const p = document.getElementById('mapPop'); if (p) p.remove(); };

  const _go = window.go;
  window.go = function (t) { closePop(); return _go(t); };

  window.openNotifications = async function () {
    const notes = await papi('notifs');
    pop('Notifications', (notes.length
      ? notes.map(n => `<div class="log"><div>${esc(n.text)}</div><small class="mute">${esc(n.created)}${n.read_at ? '' : ' · New'}</small></div>`).join('')
      : '<p class="mute">No notifications yet.</p>'));
    await papi('notif_read');
    if (cur === 'shared') sharedView();
  };
  window.readAll = async function () { await papi('notif_read'); openNotifications(); };

  window.openMessagesInbox = async function () {
    const groups = await papi('my_groups');
    pop('Messages', groups.length
      ? groups.map(g => `<div class="item"><b>${esc(g.driver)}</b><div class="mute">Shared ride · ${g.members.length} children</div><button class="p" onclick="groupMessagesView(${g.id})">Open messages</button></div>`).join('')
      : '<p class="mute">Join or start a shared ride to message its parents and driver.</p>');
  };

  window.groupMessagesView = async function (gid) {
    const rows = await papi('group_messages', { group_id: gid });
    pop('Ride messages', `<div class="thread" id="thread_${gid}">${rows.reverse().map(m => `<div class="log"><b>${esc(m.sender)}</b> <small class="mute">${esc(m.created)}</small><div>${esc(m.message)}</div></div>`).join('') || '<p class="mute">No messages yet.</p>'}</div>
      <label>Message<textarea id="msg_${gid}" maxlength="1000" placeholder="Message the other parent(s) and driver"></textarea></label>
      <div class="row"><button class="p" onclick="sendGroupMessage(${gid})">Send</button><button class="link" onclick="openMessagesInbox()">Back</button></div>`);
    const t = document.getElementById('thread_' + gid); if (t) t.scrollTop = t.scrollHeight;
  };
})();