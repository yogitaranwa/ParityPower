// Parity — Learn pages: the small inline "check yourself" widgets.
// One correct option per block, marked with data-answer on the container.
// No dependencies, no network.

const blocks = document.querySelectorAll('.check');

blocks.forEach((block) => {
  const options = Array.from(block.querySelectorAll('.check-opt'));
  const why = block.querySelector('.check-why');
  const answer = Number(block.dataset.answer);

  options.forEach((option, index) => {
    option.addEventListener('click', () => {
      if (block.dataset.done === '1') return;
      block.dataset.done = '1';

      options.forEach((other, otherIndex) => {
        other.disabled = true;
        if (otherIndex === answer) other.classList.add('is-right');
      });

      if (index !== answer) option.classList.add('is-wrong');
      if (why) why.hidden = false;
    });
  });
});
