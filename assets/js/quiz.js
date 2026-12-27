// Parity — the beginner quiz.
//
// Ten questions, one at a time, each answered before the next appears. Every
// answer is explained, whether it was right or wrong, because the point is to
// teach rather than to score. The best score is kept in localStorage so a
// second visit shows what to beat.
//
// Numbers in the questions come from the site's own dataset: World Bank PPP
// factors for 2025 and the bundled ECB reference rates. They are the same
// figures the calculator on the front page prints.

const QUESTIONS = [
  {
    q: 'What does purchasing power parity actually compare?',
    options: [
      'What the same basket of everyday goods costs in two countries',
      'What each country\u2019s central bank charges for money',
      'How much currency each government prints',
    ],
    answer: 0,
    why: 'PPP prices a basket of household goods in every country and compares the totals. It is about prices on the ground, not about interest rates or money supply.',
  },
  {
    q: 'You have \u20b91,00,000 in India. At today\u2019s bank rate that is about $1,077. How much does the same money buy in the United States, at US prices?',
    options: ['About $1,077', 'About $5,041', 'About $50,410'],
    answer: 1,
    why: 'The bank rate gives $1,077, but prices in India are about a fifth of US prices, so the same money buys roughly $5,041 worth of everyday things there. That is a 4.7\u00d7 gap.',
  },
  {
    q: 'The market rate is 92.89 rupees to the dollar and the PPP rate is about 19.84. What does that make Indian prices?',
    options: ['About 21% of US prices', 'About 4.7% of US prices', 'About 470% of US prices'],
    answer: 0,
    why: 'Divide the PPP rate by the market rate: 19.84 \u00f7 92.89 \u2248 0.21. Indian prices are roughly a fifth of US prices, and 1 \u00f7 0.21 \u2248 4.7 is the buying-power gap.',
  },
  {
    q: 'Which of these does the market exchange rate track most closely?',
    options: [
      'The price of rent, haircuts and bus tickets',
      'Money moving between countries for trade and investment',
      'The price of the same shopping basket everywhere',
    ],
    answer: 1,
    why: 'Exchange rates follow capital flows, interest rates and trade. They are not a price list, which is why they drift away from what things actually cost.',
  },
  {
    q: 'A country has a price level of 123 against the United States at 100. What does that mean?',
    options: [
      'Prices there are about 23% higher than in the US',
      'Prices there are 123% higher than in the US',
      'Prices there are 1.23% higher than in the US',
    ],
    answer: 0,
    why: 'The index is relative to 100. 123 means 23% more expensive on average, which is roughly Switzerland today. India sits near 21, meaning 79% cheaper.',
  },
  {
    q: 'Which of these tends to cost about the same in every country?',
    options: ['A haircut', 'A phone or a laptop', 'A litre of milk'],
    answer: 1,
    why: 'Anything that is traded freely converges to one world price. Services like a haircut and perishables like milk are priced by local wages and local costs, so they stay far apart.',
  },
  {
    q: 'Two offers: \u20b918,00,000 a year in Bengaluru, or $95,000 a year in Austin. On prices alone, how do they compare?',
    options: [
      'Austin is about five times better',
      'They are roughly equal',
      'Bengaluru is about five times better',
    ],
    answer: 1,
    why: 'At purchasing power the Indian salary is worth about $90,700 in US prices, so the two offers land within a few percent of each other. At the bank rate the Indian offer looks like $19,378, which is the trap.',
  },
  {
    q: 'Why does the World Bank publish PPP factors only once a year?',
    options: [
      'Because prices are collected in a coordinated global price survey, not daily',
      'Because governments refuse to share monthly prices',
      'Because exchange rates only change once a year',
    ],
    answer: 0,
    why: 'The factors come from the International Comparison Program, which surveys prices across countries in rounds. Exchange rates move every working day; the price comparison does not.',
  },
  {
    q: 'A country\u2019s price level is 34. You arrive with $1,000. Roughly what does it feel like you have?',
    options: ['About $340', 'About $2,940', 'Exactly $1,000'],
    answer: 1,
    why: 'Divide by the price level: 1,000 \u00f7 0.34 \u2248 2,941. Prices are about a third of US prices, so your money stretches about three times as far.',
  },
  {
    q: 'What does a PPP number not tell you?',
    options: [
      'How prices compare on average between two countries',
      'What one particular person\u2019s life would cost, or how good it would be',
      'Roughly how far your money stretches on everyday goods',
    ],
    answer: 1,
    why: 'PPP is a national average over a basket. It says nothing about where you would live, what you would eat, or the quality of what you get. It is a starting point, not a verdict.',
  },
];

const shell = document.querySelector('[data-quiz]');

if (shell) {
  const card = shell.querySelector('.quiz-card');
  const progressLabel = shell.querySelector('[data-progress]');
  const fill = shell.querySelector('.quiz-fill');
  const qEl = shell.querySelector('.quiz-q');
  const optsEl = shell.querySelector('.quiz-opts');
  const whyEl = shell.querySelector('.quiz-why');
  const nextBtn = shell.querySelector('[data-next]');
  const doneEl = shell.querySelector('.quiz-done');
  const BEST_KEY = 'parity.quiz.best';

  let index = 0;
  let score = 0;
  let answered = false;
  const misses = [];

  const letters = ['A', 'B', 'C', 'D'];

  function render() {
    const item = QUESTIONS[index];
    answered = false;
    progressLabel.textContent = `Question ${index + 1} of ${QUESTIONS.length}`;
    fill.style.width = `${(index / QUESTIONS.length) * 100}%`;
    qEl.textContent = item.q;
    whyEl.hidden = true;
    whyEl.innerHTML = '';
    nextBtn.hidden = true;
    optsEl.innerHTML = '';

    item.options.forEach((text, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quiz-opt';
      button.innerHTML = `<span class="key">${letters[i]}</span><span>${text}</span>`;
      button.addEventListener('click', () => answer(i, button));
      optsEl.appendChild(button);
    });
  }

  function answer(picked, button) {
    if (answered) return;
    answered = true;

    const item = QUESTIONS[index];
    const buttons = Array.from(optsEl.children);
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (i === item.answer) b.classList.add('is-right');
    });

    if (picked === item.answer) {
      score += 1;
    } else {
      button.classList.add('is-wrong');
      misses.push(item);
    }

    whyEl.innerHTML = `<b>${picked === item.answer ? 'Right.' : 'Not quite.'}</b> ${item.why}`;
    whyEl.hidden = false;
    nextBtn.hidden = false;
    nextBtn.textContent = index === QUESTIONS.length - 1 ? 'See your score' : 'Next question';
  }

  function finish() {
    fill.style.width = '100%';
    progressLabel.textContent = 'Finished';
    card.hidden = true;
    doneEl.hidden = false;

    const best = Number(localStorage.getItem(BEST_KEY) || 0);
    if (score > best) localStorage.setItem(BEST_KEY, String(score));

    doneEl.querySelector('.quiz-score').textContent = `${score} / ${QUESTIONS.length}`;
    const ring = doneEl.querySelector('.arc');
    const total = 339.29;
    ring.style.strokeDashoffset = String(total - (total * score) / QUESTIONS.length);

    const verdict =
      score === QUESTIONS.length
        ? 'Every one right. You can explain parity to someone else now.'
        : score >= 7
        ? 'Solid. Read the chapters you missed and the front page will make more sense than it did.'
        : score >= 4
        ? 'A fair start. The first three chapters cover most of what tripped you up.'
        : 'Worth reading the chapters in order, then coming back. It clicks quickly.';
    doneEl.querySelector('[data-verdict]').textContent = verdict;

    const review = doneEl.querySelector('.quiz-review');
    if (misses.length === 0) {
      review.innerHTML = '<span>Nothing to review.</span>';
    } else {
      review.innerHTML = misses
        .map((m) => `<span><b>${m.q}</b><br />${m.why}</span>`)
        .join('');
    }

    const bestLine = doneEl.querySelector('[data-best]');
    bestLine.textContent = `Best so far: ${Math.max(best, score)} of ${QUESTIONS.length}.`;
  }

  nextBtn.addEventListener('click', () => {
    if (index === QUESTIONS.length - 1) {
      finish();
      return;
    }
    index += 1;
    render();
  });

  shell.querySelector('[data-restart]').addEventListener('click', () => {
    index = 0;
    score = 0;
    misses.length = 0;
    doneEl.hidden = true;
    card.hidden = false;
    render();
  });

  render();
}
