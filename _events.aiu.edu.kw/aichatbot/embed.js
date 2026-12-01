(function () {
    function getCurrentScript() {
        return document.currentScript || document.getElementsByTagName('script')[document.getElementsByTagName('script').length - 1];
    }

    const script = getCurrentScript();
    if (!script) return;

    function boot() {
    const apiKey     = script.dataset.apiKey;
    const siteName   = script.dataset.siteName   || document.title || 'Website Chatbot';
    const siteUrl    = script.dataset.siteUrl    || window.location.origin;
    const siteKey    = script.dataset.siteKey    || (function () { try { return new URL(siteUrl).hostname; } catch (e) { return ''; } })();
    const pageTitle  = script.dataset.pageTitle  || document.title || '';
    const pageUrl    = script.dataset.pageUrl    || window.location.href;
    const siteContext = script.dataset.siteContext || '';
    const pageContext = script.dataset.pageContext || getAutoPageContext();
    const title      = script.dataset.title      || 'Ask Sanad';
    const apiUrl     = script.dataset.apiUrl     || getDefaultApiUrl();
    const accentColor = script.dataset.accentColor || '#8B1A1A';
    const launcherColor = script.dataset.launcherColor || '#f7faff';
    const logoUrl    = script.dataset.logoUrl    || (getScriptBaseUrl() + '/sanad_avatar.gif');
    const launcherAvatarUrl = script.dataset.launcherAvatarUrl || (getScriptBaseUrl() + '/sanad_avatar_launcher_110.mp4');
    const conversationHistory = [];
    let pendingPortalUrl = null;

    // Persist one session id per browser tab so all chats from the same visit
    // are grouped together in analytics instead of each message being counted
    // as its own session.
    const sessionId = (function () {
        const key = 'aiu_chatbot_session_id';
        try {
            const existing = sessionStorage.getItem(key);
            if (existing) return existing;
            const id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
                const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
                return v.toString(16);
            });
            sessionStorage.setItem(key, id);
            return id;
        } catch (e) {
            return null;
        }
    })();

    function getScriptBaseUrl() {
        try {
            const url  = new URL(script.src, window.location.href);
            const path = url.pathname.replace(/\/embed\.js$/, '');
            return url.origin + path;
        } catch (e) { return window.location.origin; }
    }

    function getDefaultApiUrl() {
        return new URL('/api/chat', window.location.origin).href;
    }

    function getMetaContent(name) {
        const el = document.querySelector(`meta[name='${name}']`) || document.querySelector(`meta[property='${name}']`);
        return el ? el.getAttribute('content') : '';
    }

    function getAutoPageContext() {
        const description = getMetaContent('description') || getMetaContent('og:description') || '';
        var headingElement = document.querySelector('h1');
        const heading = headingElement ? headingElement.innerText || '' : '';
        const main        = document.querySelector('main') || document.body;
        const cleaned     = (main.innerText || '').replace(/\s+/g, ' ').trim();
        const snippet     = cleaned.length > 1200 ? cleaned.slice(0, 1200) : cleaned;
        return [description, heading ? `Page heading: ${heading}` : '', snippet].filter(Boolean).join(' ').trim();
    }

    // ── Markdown-lite renderer ──────────────────────────────────────────────
    function renderMarkdown(text) {
        // Extract links before escaping so URLs are preserved
        const linkPlaceholders = [];
        text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, function (_, linkText, url) {
            const idx = linkPlaceholders.length;
            linkPlaceholders.push('<a href="' + url + '" target="_blank" style="color:' + accentColor + ';text-decoration:underline;">' + linkText + '</a>');
            return '\x00LINK' + idx + '\x00';
        });
        // Also handle bare URLs not wrapped in markdown
        text = text.replace(/(?<!href=")(https?:\/\/[^\s<>"']+)/g, function (url) {
            const idx = linkPlaceholders.length;
            linkPlaceholders.push('<a href="' + url + '" target="_blank" style="color:' + accentColor + ';text-decoration:underline;">' + url + '</a>');
            return '\x00LINK' + idx + '\x00';
        });

        // Escape HTML
        text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        // Bold **text** or __text__
        text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        text = text.replace(/__(.+?)__/g, '<strong>$1</strong>');

        // Italic *text* or _text_
        text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
        text = text.replace(/_(.+?)_/g, '<em>$1</em>');

        // Inline code `code`
        text = text.replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:1px 4px;border-radius:3px;font-size:12px;">$1</code>');

        // Restore links
        text = text.replace(/\x00LINK(\d+)\x00/g, function (_, idx) { return linkPlaceholders[+idx]; });


        // Split into lines for list processing
        const lines = text.split('\n');
        const output = [];
        let inList = false;
        let headingCounter = 0;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const headingMatch = line.match(/^#{1,3}\s+(.+)/);
            const bulletMatch  = line.match(/^[\s]*[-*•]\s+(.+)/);
            const numberMatch  = line.match(/^[\s]*(\d+)\.\s+(.+)/);

            if (headingMatch) {
                if (inList) { output.push(inList === 'ul' ? '</ul>' : '</ol>'); inList = false; }
                headingCounter++;
                output.push(`<div style="font-weight:700;margin:8px 0 4px;">${headingCounter}. ${headingMatch[1]}</div>`);
            } else if (bulletMatch) {
                if (!inList) { output.push('<ul style="margin:6px 0 6px 16px;padding:0;">'); inList = 'ul'; }
                else if (inList === 'ol') { output.push('</ol><ul style="margin:6px 0 6px 16px;padding:0;">'); inList = 'ul'; }
                output.push(`<li style="margin:2px 0;">${bulletMatch[1]}</li>`);
            } else if (numberMatch) {
                if (inList === 'ul') { output.push('</ul>'); inList = false; }
                else if (inList === 'ol') { output.push('</ol>'); inList = false; }
                output.push(`<div style="margin:4px 0;"><strong>${numberMatch[1]}.</strong> ${numberMatch[2]}</div>`);
            } else {
                if (inList) { output.push(inList === 'ul' ? '</ul>' : '</ol>'); inList = false; }
                if (line.trim() === '') {
                    output.push('<br>');
                } else {
                    output.push(`<span style="display:block;margin:2px 0;">${line}</span>`);
                }
            }
        }
        if (inList) output.push(inList === 'ul' ? '</ul>' : '</ol>');

        return output.join('');
    }

    // ── Inject styles ───────────────────────────────────────────────────────
    const style = document.createElement('style');
    style.textContent = `
        #aiu-chat-launcher {
            position: fixed;
            bottom: 24px;
            right: 24px;
            height: var(--aiu-launcher-avatar-size);
            padding: 0 22px 0 0;
            border-radius: 9999px;
            background: ${launcherColor};
            color: #1e293b;
            border: 1.5px solid #e2e8f0;
            cursor: pointer;
            box-shadow: 0 4px 20px rgba(0,0,0,0.15);
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            z-index: 99998;
            transition: transform .2s, box-shadow .2s;
            white-space: nowrap;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 13px;
            font-weight: 600;
            --aiu-launcher-avatar-size: 92px;
        }
        #aiu-chat-launcher:hover { transform: scale(1.05); box-shadow: 0 6px 24px rgba(0,0,0,0.2); }
        #aiu-chat-launcher .aiu-launcher-icon {
            width: var(--aiu-launcher-avatar-size);
            height: var(--aiu-launcher-avatar-size);
            flex: 0 0 var(--aiu-launcher-avatar-size);
            display:block;
            padding: 0;
            margin: 0;
            background-color: inherit;
            border: none;
            box-shadow: none;
            overflow: hidden;
            border-radius: 9999px;
        }
        #aiu-chat-launcher .aiu-launcher-icon img {
            width:100%;
            height:100%;
            display:block;
            object-fit:contain;
            image-rendering:-webkit-optimize-contrast;
            image-rendering:crisp-edges;
            image-rendering:auto;
        }
        #aiu-chat-launcher .aiu-launcher-icon video {
            width:100%;
            height:100%;
            display:block;
            object-fit:contain;
            background:inherit;
        }
        #aiu-chat-launcher .aiu-launcher-label { color:#1e293b; font-size:16px; font-weight:700; letter-spacing: -0.01em; }

        #aiu-chat-panel {
            position: fixed;
            bottom: 90px;
            right: 24px;
            width: 384px;
            max-width: calc(100vw - 48px);
            height: min(680px, calc(100vh - 120px));
            max-height: calc(100vh - 120px);
            border-radius: 16px;
            box-shadow: 0 12px 40px rgba(0,0,0,0.18);
            background: #fff;
            display: flex;
            flex-direction: column;
            z-index: 99999;
            overflow: hidden;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 14px;
            transition: max-height .25s ease, opacity .2s;
        }
        #aiu-chat-panel.minimized { max-height: 52px; }
        #aiu-chat-panel.hidden    { display: none; }

        #aiu-chat-header {
            background: ${accentColor};
            color: #fff;
            padding: 0 14px;
            height: 52px;
            display: flex;
            align-items: center;
            cursor: grab;
            user-select: none;
            flex-shrink: 0;
            border-radius: 16px 16px 0 0;
        }
        #aiu-chat-panel.minimized #aiu-chat-header { border-radius: 16px; }
        #aiu-chat-header:active { cursor: grabbing; }
        #aiu-chat-header-title { flex: 1; font-weight: 700; font-size: 15px; }

        .aiu-hbtn {
            background: none;
            border: none;
            color: rgba(255,255,255,0.85);
            cursor: pointer;
            padding: 4px 6px;
            font-size: 18px;
            line-height: 1;
            border-radius: 6px;
            transition: background .15s;
        }
        .aiu-hbtn:hover { background: rgba(255,255,255,0.2); color:#fff; }

        #aiu-chat-messages {
            flex: 1;
            overflow-y: auto;
            padding: 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            background: #f8fafc;
            align-items: flex-start;
        }
        #aiu-chat-messages::-webkit-scrollbar { width: 4px; }
        #aiu-chat-messages::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }

        .aiu-msg {
            max-width: 88%;
            padding: 10px 13px;
            border-radius: 14px;
            line-height: 1.55;
            word-break: break-word;
        }
        .aiu-msg-user {
            align-self: unset;
            margin-left: auto;
            max-width: 75%;
            background: ${accentColor};
            color: #fff;
            border-bottom-right-radius: 4px;
            text-align: left;
        }
        .aiu-msg-bot {
            align-self: flex-start;
            background: #eef2ff;
            color: #1e293b;
            border-bottom-left-radius: 4px;
            text-align: left;
        }
        .aiu-msg-bot a { color: ${accentColor}; }
        .aiu-portal-btn {
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            padding: 10px 14px;
            border-radius: 14px;
            border: 1.5px solid ${accentColor};
            background: #fff;
            color: ${accentColor};
            font: inherit;
            font-weight: 700;
            text-decoration: none;
            cursor: pointer;
            box-shadow: 0 2px 10px rgba(139,26,26,0.08);
        }
        .aiu-portal-btn:hover {
            background: ${accentColor};
            color: #fff;
        }
        .aiu-portal-btn small {
            display: block;
            font-weight: 600;
            opacity: .85;
            font-size: 11px;
            line-height: 1.2;
        }

        .aiu-chat-disclaimer {
            flex-basis: 100%;
            order: 3;
            padding: 2px 2px 0;
            color: #94a3b8;
            font-size: 10px;
            line-height: 1.3;
            background: transparent;
            border-top: none;
            opacity: 0.9;
        }
        .aiu-chat-disclaimer-inner {
            display: flex;
            gap: 6px;
            align-items: center;
            padding: 0;
            border: 0;
            border-radius: 0;
            background: transparent;
        }
        .aiu-chat-disclaimer-badge {
            flex: 0 0 auto;
            width: 14px;
            height: 14px;
            border-radius: 999px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            background: rgba(148, 163, 184, 0.16);
            color: #64748b;
            font-weight: 600;
            font-size: 9px;
            margin-top: 0;
        }
        .aiu-chat-disclaimer-text strong { color: inherit; font-weight: 600; }

        #aiu-chat-footer {
            padding: 12px;
            border-top: 1px solid #e2e8f0;
            display: flex;
            gap: 8px;
            background: #fff;
            flex-shrink: 0;
            flex-wrap: wrap;
        }
        #aiu-chat-input {
            flex: 1;
            min-width: 0;
            padding: 10px 12px;
            border: 1px solid #cbd5e1;
            border-radius: 10px;
            outline: none;
            font-size: 13px;
            font-family: inherit;
            transition: border-color .15s;
        }
        #aiu-chat-input:focus { border-color: ${accentColor}; }
        #aiu-chat-send {
            background: ${accentColor};
            color: #fff;
            border: none;
            padding: 10px 16px;
            border-radius: 10px;
            cursor: pointer;
            font-weight: 700;
            font-size: 13px;
            transition: opacity .15s;
            white-space: nowrap;
        }
        #aiu-chat-send:disabled { opacity: 0.6; cursor: not-allowed; }

        .aiu-suggestions {
            display: grid;
            grid-template-columns: 1fr;
            gap: 8px;
            width: 100%;
            align-self: stretch;
            margin-top: 4px;
        }
        .aiu-suggestion-btn {
            background: transparent;
            border: 1.5px solid ${accentColor};
            color: ${accentColor};
            border-radius: 20px;
            padding: 8px 14px;
            font-size: 13px;
            font-family: inherit;
            text-align: center;
            cursor: pointer;
            transition: background .15s, color .15s;
            width: 100%;
            min-height: 44px;
        }
        .aiu-suggestion-btn:hover { background: ${accentColor}; color: #fff; }

        .aiu-typing span {
            display: inline-block;
            width: 6px; height: 6px;
            margin: 0 2px;
            background: #94a3b8;
            border-radius: 50%;
            animation: aiu-bounce .9s infinite;
        }
        .aiu-typing span:nth-child(2) { animation-delay: .15s; }
        .aiu-typing span:nth-child(3) { animation-delay: .30s; }
        @keyframes aiu-bounce {
            0%,80%,100% { transform: translateY(0); }
            40%          { transform: translateY(-6px); }
        }
        @media (max-width: 640px) {
            #aiu-chat-launcher {
                bottom: 16px;
                right: 16px;
                height: var(--aiu-launcher-avatar-size);
                padding: 0 14px 0 0;
                font-size: 12px;
                --aiu-launcher-avatar-size: 80px;
            }
            #aiu-chat-launcher .aiu-launcher-icon { flex-basis: var(--aiu-launcher-avatar-size); }
            #aiu-chat-panel {
                left: 8px;
                right: 8px;
                top: 8px;
                bottom: 8px;
                width: auto;
                max-width: none;
                height: calc(100vh - 16px);
                max-height: calc(100vh - 16px);
            }
            #aiu-chat-messages {
                padding: 12px;
            }
            #aiu-chat-footer {
                padding: 10px;
            }
            .aiu-suggestion-btn {
                font-size: 12px;
                padding: 10px 12px;
            }
            #aiu-chat-input {
                flex-basis: 100%;
            }
            #aiu-chat-send {
                width: 100%;
            }
            .aiu-msg {
                max-width: 92%;
            }
            .aiu-chat-disclaimer {
                font-size: 9px;
            }
            .aiu-chat-disclaimer-inner {
                gap: 5px;
            }
        }
        @media (max-width: 420px) {
            #aiu-chat-header-title {
                font-size: 14px;
            }
            .aiu-msg {
                max-width: 100%;
            }
            .aiu-suggestion-btn {
                font-size: 11.5px;
                padding: 10px 10px;
            }
        }
    `;
    document.head.appendChild(style);

    // ── Launcher button ─────────────────────────────────────────────────────
    const launcher = document.createElement('button');
    launcher.id = 'aiu-chat-launcher';
    launcher.title = 'Chat with ' + title;
    launcher.innerHTML = `<div class="aiu-launcher-icon" aria-hidden="true"></div><span class="aiu-launcher-label">${title}</span>`;
    document.body.appendChild(launcher);

    (function renderLauncherAvatar() {
        const icon = launcher.querySelector('.aiu-launcher-icon');
        if (!icon) return;
        const isVideo = /\.(mp4|webm|mov)(?:[?#].*)?$/i.test(launcherAvatarUrl);
        if (isVideo) {
            const video = document.createElement('video');
            video.src = launcherAvatarUrl;
            video.autoplay = true;
            video.loop = true;
            video.muted = true;
            video.playsInline = true;
            video.preload = 'auto';
            video.setAttribute('playsinline', '');
            video.setAttribute('aria-hidden', 'true');
            video.addEventListener('error', function () {
                icon.innerHTML = `<img src="${logoUrl}" alt="Sanad">`;
            });
            icon.appendChild(video);
            return;
        }
        icon.innerHTML = `<img src="${launcherAvatarUrl}" alt="Sanad">`;
    })();

    // ── Chat panel ──────────────────────────────────────────────────────────
    const panel = document.createElement('div');
    panel.id    = 'aiu-chat-panel';
    panel.classList.add('hidden');
    panel.innerHTML = `
        <div id="aiu-chat-header">
            <span id="aiu-chat-header-title">${title}</span>
            <button class="aiu-hbtn" id="aiu-chat-minimize" title="Close">&#8722;</button>
        </div>
        <div id="aiu-chat-messages"></div>
        <div id="aiu-chat-footer">
            <input id="aiu-chat-input"  type="text" placeholder="Type your question…" autocomplete="off"/>
            <button id="aiu-chat-send">Send</button>
            <div class="aiu-chat-disclaimer" aria-label="AI disclaimer">
                <div class="aiu-chat-disclaimer-inner">
                    <span class="aiu-chat-disclaimer-badge">i</span>
                    <div class="aiu-chat-disclaimer-text">
                        <strong>Note:</strong> AI can make mistakes. Verify important info.
                        <span dir="rtl">يمكن للذكاء الاصطناعي أن يرتكب أخطاء</span>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(panel);

    const messagesEl = panel.querySelector('#aiu-chat-messages');
    const inputEl    = panel.querySelector('#aiu-chat-input');
    const sendBtn    = panel.querySelector('#aiu-chat-send');
    const header     = panel.querySelector('#aiu-chat-header');
    const minBtn     = panel.querySelector('#aiu-chat-minimize');

    // ── Suggestions ──────────────────────────────────────────────────────────
    const suggestions = [
        { label: 'Programs Available in AIU',       query: 'What programs and majors are available at AIU?' },
        {
            label: 'Apply to AIU (انضم إلينا)',
            query: 'How can I apply to AIU? What are the admission requirements?',
            actionUrl: 'https://admissions.aiu.edu.kw/'
        },
        { label: 'AIU البرامج المتاحة في جامعة',    query: 'ما هي البرامج والتخصصات المتاحة في جامعة AIU الدولية الأمريكية؟ اذكر جميع الكليات والتخصصات.' },
    ];
    let suggestionsShown = false;

    function showSuggestions() {
        if (suggestionsShown) return;
        suggestionsShown = true;

        const wrap = document.createElement('div');
        wrap.className = 'aiu-suggestions';
        wrap.id = 'aiu-suggestions';
        suggestions.forEach(function (item) {
            const btn = document.createElement('button');
            btn.className = 'aiu-suggestion-btn';
            btn.textContent = item.label;
            btn.addEventListener('click', function () {
                hideSuggestions();
                inputEl.value = item.query;
                if (item.actionUrl) {
                    window.open(item.actionUrl, '_blank', 'noopener,noreferrer');
                    pendingPortalUrl = item.actionUrl;
                }
                sendMessage();
            });
            wrap.appendChild(btn);
        });
        messagesEl.appendChild(wrap);
        addMessage('Hello, I am your virtual assistant.<br>How can I help you? Select the options above or ask anything', 'bot');
        messagesEl.scrollTop = 0;
    }

    function hideSuggestions() {
        const el = document.getElementById('aiu-suggestions');
        if (el) el.remove();
    }

    // ── Open / reset+close ──────────────────────────────────────────────────
    function openPanel() {
        panel.classList.remove('hidden');
        launcher.style.display = 'none';
        showSuggestions();
        inputEl.focus();
    }
    function resetAndClose() {
        panel.classList.add('hidden');
        launcher.style.display = '';
    }

    launcher.addEventListener('click', openPanel);
    minBtn.addEventListener('click', resetAndClose);

    // ── Drag ────────────────────────────────────────────────────────────────
    let dragging = false, dragOffX = 0, dragOffY = 0;

    header.addEventListener('mousedown', function (e) {
        if (e.target === minBtn) return;
        dragging = true;
        const rect = panel.getBoundingClientRect();
        dragOffX   = e.clientX - rect.left;
        dragOffY   = e.clientY - rect.top;
        panel.style.transition = 'none';
    });

    document.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        const x = e.clientX - dragOffX;
        const y = e.clientY - dragOffY;
        panel.style.right  = 'auto';
        panel.style.bottom = 'auto';
        panel.style.left   = Math.max(0, Math.min(x, window.innerWidth  - panel.offsetWidth))  + 'px';
        panel.style.top    = Math.max(0, Math.min(y, window.innerHeight - panel.offsetHeight)) + 'px';
    });

    document.addEventListener('mouseup', function () {
        dragging = false;
        panel.style.transition = '';
    });

    // ── Messages ─────────────────────────────────────────────────────────────
    function createBotAvatar() {
        const av = document.createElement('div');
        av.style.cssText = 'width:72px;height:72px;border-radius:18px;background:transparent;border:none;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;margin-top:2px;';
        const avatarUrl = launcherAvatarUrl || logoUrl;
        if (avatarUrl && /\.(mp4|webm|mov)(?:[?#].*)?$/i.test(avatarUrl)) {
            const video = document.createElement('video');
            video.src = avatarUrl;
            video.autoplay = true;
            video.loop = true;
            video.muted = true;
            video.playsInline = true;
            video.preload = 'auto';
            video.setAttribute('playsinline', '');
            video.setAttribute('aria-hidden', 'true');
            video.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;background:transparent;';
            video.onerror = function () {
                av.innerHTML = '';
                const img = document.createElement('img');
                img.src = logoUrl;
                img.alt = 'Sanad';
                img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
                av.appendChild(img);
            };
            av.appendChild(video);
        } else if (avatarUrl) {
            const img = document.createElement('img');
            img.src = avatarUrl;
            img.alt = 'Sanad';
            img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
            img.onerror = function () { this.style.display = 'none'; };
            av.appendChild(img);
        }
        return av;
    }

    function addMessage(html, type) {
        if (type === 'bot') {
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex;align-items:flex-start;gap:8px;align-self:flex-start;max-width:90%;';
            const el = document.createElement('div');
            el.className = 'aiu-msg aiu-msg-bot';
            el.style.cssText = 'max-width:100%;align-self:unset;';
            el.innerHTML = html;
            wrapper.appendChild(createBotAvatar());
            wrapper.appendChild(el);
            messagesEl.appendChild(wrapper);
            messagesEl.scrollTop = messagesEl.scrollHeight;
            return el;
        }
        const el = document.createElement('div');
        el.className = 'aiu-msg aiu-msg-' + type;
        el.innerHTML = html;
        messagesEl.appendChild(el);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        return el;
    }

    function addPortalBubble(url) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;align-items:flex-start;gap:8px;align-self:flex-start;max-width:90%;';
        const avatar = createBotAvatar();
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aiu-portal-btn';
        btn.innerHTML = 'Apply Now<small>Open application portal</small>';
        btn.addEventListener('click', function () {
            window.open(url, '_blank', 'noopener,noreferrer');
        });
        wrap.appendChild(avatar);
        wrap.appendChild(btn);
        messagesEl.appendChild(wrap);
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function addHistory(role, content) {
        conversationHistory.push({ role, content });
        if (conversationHistory.length > 10) {
            conversationHistory.splice(0, conversationHistory.length - 10);
        }
    }

    function showTyping() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'display:flex;align-items:flex-start;gap:8px;align-self:flex-start;';
        const el = document.createElement('div');
        el.className = 'aiu-msg aiu-msg-bot aiu-typing';
        el.innerHTML = '<span></span><span></span><span></span>';
        wrapper.appendChild(createBotAvatar());
        wrapper.appendChild(el);
        messagesEl.appendChild(wrapper);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        return wrapper;
    }

    // ── Send ─────────────────────────────────────────────────────────────────
    async function sendMessage() {
        const text = inputEl.value.trim();
        if (!text) return;

        hideSuggestions();
        addMessage(text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'), 'user');
        addHistory('user', text);
        inputEl.value = '';
        if (pendingPortalUrl) {
            addPortalBubble(pendingPortalUrl);
            pendingPortalUrl = null;
        }
        sendBtn.disabled  = true;
        sendBtn.textContent = '…';

        const typing = showTyping();

        try {
            const res = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(apiKey ? { 'X-Chatbot-Api-Key': apiKey } : {}),
                },
                    body: JSON.stringify({
                        message:      text,
                        session_id:   sessionId,
                        site_key:     siteKey,
                        site_name:    siteName,
                        site_url:     siteUrl,
                        site_context: siteContext,
                        page_title:   pageTitle,
                        page_url:     pageUrl,
                        page_context: pageContext,
                        messages:     conversationHistory,
                    }),
                });

            typing.remove();

            if (!res.ok) {
                const j = await res.json().catch(() => null);
                addMessage(j?.error || 'Request failed. Please try again.', 'bot');
                } else {
                    const data = await res.json();
                    addMessage(renderMarkdown(data.reply || 'No response returned.'), 'bot');
                    addHistory('assistant', data.reply || 'No response returned.');
                }
        } catch (err) {
            typing.remove();
            addMessage('Unable to connect. Please check your connection.', 'bot');
            console.error('AIU Chatbot error:', err);
        } finally {
            sendBtn.disabled    = false;
            sendBtn.textContent = 'Send';
            inputEl.focus();
        }
    }

    sendBtn.addEventListener('click', sendMessage);
    inputEl.addEventListener('keypress', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); sendMessage(); }
    });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
