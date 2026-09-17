import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

global.ResizeObserver = ResizeObserverMock
