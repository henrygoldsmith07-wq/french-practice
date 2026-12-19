// Regression: the error boundary must keep the thrown Error's message.
// `Error.message` is non-enumerable, so `{ ...error }` drops it; the technical
// panel then rendered "Error: Unknown error" instead of the real cause.
//
// Run: node --import ./tests/register-jsx.mjs tests/error-boundary-message.render.test.mjs
console.error = () => {}; // componentDidCatch logs the caught error deliberately

const ErrorBoundary = (await import('../src/components/WithErrorBoundary.jsx')).default;
const assert = (await import('node:assert/strict')).default;

const MESSAGE = 'boom: cannot read props of undefined';
const error = new Error(MESSAGE);
const errorInfo = { componentStack: '\n    at Boom (src/components/Boom.jsx:3:9)' };

const boundary = new ErrorBoundary({});
boundary.setState = (patch) => {
  Object.assign(boundary.state, typeof patch === 'function' ? patch(boundary.state) : patch);
};
Object.assign(boundary.state, ErrorBoundary.getDerivedStateFromError(error));
boundary.componentDidCatch(error, errorInfo);

assert.equal(boundary.state.hasError, true, 'boundary entered the error state');
assert.equal(boundary.state.error.message, MESSAGE, 'the real message survives componentDidCatch');
assert.equal(boundary.state.error.componentStack, errorInfo.componentStack, 'component stack is available to the dev panel');
console.log('error boundary preserves the thrown message');
