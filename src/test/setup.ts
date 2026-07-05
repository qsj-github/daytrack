import '@testing-library/jest-dom'
import 'fake-indexeddb/auto'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

global.ResizeObserver = ResizeObserverMock
