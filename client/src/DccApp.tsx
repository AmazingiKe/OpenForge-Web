import { RouterProvider } from 'react-router-dom';
import { dccRouter } from './routes/dcc';
import { VersionUpdateBanner } from '@/shared/components/VersionUpdateBanner';

function DccApp() {
  return (
    <>
      <RouterProvider router={dccRouter} />
      <VersionUpdateBanner />
    </>
  )
}

export default DccApp
