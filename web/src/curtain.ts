let raised: Promise<void> = Promise.resolve();

/** Tells the page to wait with its own entrance until the intro has left. */
export function lowerCurtain(): () => void {
  let raise = () => {};
  raised = new Promise((resolve) => {
    raise = resolve;
  });
  return raise;
}

export const curtainRaised = () => raised;
