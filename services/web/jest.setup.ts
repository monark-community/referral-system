// Purpose: Global test setup - adds the DOM matchers (toBeInTheDocument, toBeDisabled, ...) to expect
// Notes:
// - viem, which checks wallet addresses, needs TextEncoder. Every browser has it, but jsdom leaves it out

import "@testing-library/jest-dom";
import { TextDecoder, TextEncoder } from "node:util";

Object.assign(globalThis, { TextEncoder, TextDecoder });
