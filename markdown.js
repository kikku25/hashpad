(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HashpadMarkdown = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return HTML_ESCAPE_MAP[ch];
    });
  }

  function sanitizeHref(escapedUrl) {
    var trimmed = String(escapedUrl).trim();
    if (!trimmed || /[\s\u0000-\u001f]/.test(trimmed)) {
      return null;
    }
    var lower = trimmed.toLowerCase();
    if (
      lower.indexOf('https://') === 0 ||
      lower.indexOf('http://') === 0 ||
      lower.indexOf('mailto:') === 0
    ) {
      return trimmed;
    }
    return null;
  }

  function renderInline(rawText) {
    var tokens = [];
    function stash(html) {
      var token = '\u0000T' + tokens.length + '\u0000';
      tokens.push(html);
      return token;
    }

    var escaped = escapeHtml(rawText);

    // Protect inline code spans first so inner markdown markers stay literal.
    escaped = escaped.replace(/`([^`\n]+)`/g, function (_m, code) {
      return stash('<code>' + code + '</code>');
    });

    // Safe links: only http://, https://, and mailto: schemes are permitted.
    escaped = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (match, label, url) {
      var safeUrl = sanitizeHref(url);
      if (!safeUrl) {
        return match;
      }
      return stash(
        '<a href="' +
          safeUrl +
          '" target="_blank" rel="noopener noreferrer">' +
          label +
          '</a>'
      );
    });

    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    escaped = escaped.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    escaped = escaped.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    escaped = escaped.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    escaped = escaped.replace(/(^|[^_\w])_([^_\n]+)_(?![_\w])/g, '$1<em>$2</em>');

    return escaped.replace(/\u0000T(\d+)\u0000/g, function (_m, idx) {
      return tokens[Number(idx)];
    });
  }

  function renderMarkdown(rawText) {
    if (typeof rawText !== 'string' || rawText.trim() === '') {
      return '<p class="md-empty">Nothing to preview yet.</p>';
    }

    var lines = rawText.replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      // Fenced code block
      var fenceMatch = /^```([\w-]*)\s*$/.exec(line);
      if (fenceMatch) {
        var lang = fenceMatch[1] ? ' class="language-' + escapeHtml(fenceMatch[1]) + '"' : '';
        var codeLines = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(escapeHtml(lines[i]));
          i += 1;
        }
        if (i < lines.length) i += 1;
        out.push('<pre><code' + lang + '>' + codeLines.join('\n') + '</code></pre>');
        continue;
      }

      if (line.trim() === '') {
        i += 1;
        continue;
      }

      // Horizontal rule
      if (/^(?:---+|\*\*\*+|___+)\s*$/.test(line.trim())) {
        out.push('<hr>');
        i += 1;
        continue;
      }

      // Heading
      var headingMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
      if (headingMatch) {
        var level = headingMatch[1].length;
        out.push('<h' + level + '>' + renderInline(headingMatch[2]) + '</h' + level + '>');
        i += 1;
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(line)) {
        var quoteLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quoteLines.push(renderInline(lines[i].replace(/^>\s?/, '')));
          i += 1;
        }
        out.push('<blockquote>' + quoteLines.join('<br>') + '</blockquote>');
        continue;
      }

      // Task list or unordered list
      if (/^[-*+]\s+/.test(line)) {
        var isTaskList = /^[-*+]\s+\[([ xX])\](?:\s+|$)/.test(line);
        var listTag = isTaskList ? '<ul class="md-task-list">' : '<ul>';
        var listItems = [];

        while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
          var taskMatch = /^[-*+]\s+\[([ xX])\](?:\s+(.*))?$/.exec(lines[i]);
          if (taskMatch && isTaskList) {
            var checked = taskMatch[1].toLowerCase() === 'x';
            var content = taskMatch[2] || '';
            listItems.push(
              '<li class="md-task-item' +
                (checked ? ' is-done' : '') +
                '"><label><input type="checkbox" data-line-index="' +
                i +
                '"' +
                (checked ? ' checked' : '') +
                '><span>' +
                renderInline(content) +
                '</span></label></li>'
            );
          } else if (!isTaskList && !taskMatch) {
            listItems.push('<li>' + renderInline(lines[i].replace(/^[-*+]\s+/, '')) + '</li>');
          } else {
            break;
          }
          i += 1;
        }

        out.push(listTag + listItems.join('') + '</ul>');
        continue;
      }

      // Ordered list
      if (/^\d+[.)]\s+/.test(line)) {
        var orderedItems = [];
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i])) {
          orderedItems.push('<li>' + renderInline(lines[i].replace(/^\d+[.)]\s+/, '')) + '</li>');
          i += 1;
        }
        out.push('<ol>' + orderedItems.join('') + '</ol>');
        continue;
      }

      // Paragraph
      var paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^```/.test(lines[i]) &&
        !/^(#{1,6})\s+/.test(lines[i]) &&
        !/^>\s?/.test(lines[i]) &&
        !/^[-*+]\s+/.test(lines[i]) &&
        !/^\d+[.)]\s+/.test(lines[i]) &&
        !/^(?:---+|\*\*\*+|___+)\s*$/.test(lines[i].trim())
      ) {
        paraLines.push(renderInline(lines[i]));
        i += 1;
      }
      out.push('<p>' + paraLines.join('<br>') + '</p>');
    }

    return out.join('\n');
  }

  function toggleMarkdownTaskLine(rawText, lineIndex) {
    if (typeof rawText !== 'string' || typeof lineIndex !== 'number') {
      return rawText;
    }
    var usesCrlf = rawText.indexOf('\r\n') !== -1;
    var lines = rawText.replace(/\r\n?/g, '\n').split('\n');
    if (lineIndex < 0 || lineIndex >= lines.length) {
      return rawText;
    }
    lines[lineIndex] = lines[lineIndex].replace(
      /^([-*+]\s+\[)([ xX])(\](?:\s|$))/,
      function (_m, prefix, mark, suffix) {
        return prefix + (mark === ' ' ? 'x' : ' ') + suffix;
      }
    );
    return lines.join(usesCrlf ? '\r\n' : '\n');
  }

  return {
    escapeHtml: escapeHtml,
    sanitizeHref: sanitizeHref,
    renderInline: renderInline,
    renderMarkdown: renderMarkdown,
    toggleMarkdownTaskLine: toggleMarkdownTaskLine
  };
});
