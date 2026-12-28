// The example is local to this page. No account or provider is involved.
const options = document.querySelector('.options');
const choices = Array.from(options.querySelectorAll('button'));
const feedback = document.getElementById('feedback');
const explanations = [
  '“比平时多”比较的是同一条路在不同时候的人流。即使长路从 10 人增加到 20 人，短路也可能有 30 人。',
  '晴天多数人走短路，不能据此认定雨后也是这样。原文没有给出能推翻这句话的雨后人数。',
  'busier than usual 说的是长路比平时更热闹。题干却把雨后的长路和短路作比较。少了短路的人数，无法判断哪条路人多。'
];
choices.forEach((button, index) => {
  button.addEventListener('click', () => {
    choices.forEach((item, i) => {
      item.setAttribute('aria-pressed', String(item === button));
      item.classList.toggle('correct', i === 2);
    });
    const title = document.createElement('b');
    title.textContent = index === 2 ? '答对了，选 NOT GIVEN。' : '你选了 ' + button.textContent + '，答案是 NOT GIVEN。';
    document.getElementById('clue').classList.add('reveal');
    feedback.classList.add('answered');
    feedback.replaceChildren(title, explanations[index]);
  });
});
options.hidden = false;

// Fragment links to the setup instructions must also work on a fresh visit.
const menu = document.querySelector('.compact');
const linkedDetails = ['extension', 'connect'].map(id => document.getElementById(id));
function showSection(hash) {
  const section = linkedDetails.find(item => '#' + item.id === hash);
  if (section) section.open = true;
}
showSection(location.hash);
window.addEventListener('hashchange', () => showSection(location.hash));
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (link) showSection(link.hash);
  if (menu.open && (link || !menu.contains(event.target))) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.open) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});

const message = document.getElementById('message');
let noticeTimer;
function clipboardButton(selector, value, success, fallback) {
  const button = document.querySelector(selector);
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value());
      message.textContent = success;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { message.textContent = ''; }, 3200);
    } catch {
      // A multiline word list needs a textarea, since prompt flattens line breaks.
      const box = document.getElementById('manual-copy');
      box.querySelector('label').textContent = fallback;
      const text = box.querySelector('textarea');
      text.value = value();
      box.showModal();
      text.select();
    }
  });
}
clipboardButton('.share', () => document.querySelector('link[rel="canonical"]').href,
  '指南链接已复制', '请复制下方链接');
clipboardButton('#copy-words', () => Array.from(document.querySelectorAll('#wordlist div'),
  row => row.querySelector('dt').textContent + ' ' + row.querySelector('dd').textContent).join('\n'),
  '已复制三行词条，可以粘贴到「批量导入」了', '请复制这三行，粘贴到「批量导入」');
