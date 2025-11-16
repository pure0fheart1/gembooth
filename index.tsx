/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import {createRoot} from 'react-dom/client'
import AppWithAuth from './src/components/AppWithAuth.jsx'
import ErrorBoundary from './src/components/ErrorBoundary.jsx'

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <AppWithAuth />
  </ErrorBoundary>
)
