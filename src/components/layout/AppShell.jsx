import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import SecondarySidebar from './SecondarySidebar'
import Topbar from './Topbar'
import { TopbarProvider } from '@/context/TopbarContext'
import RigLoading from '@/components/RigLoading'
import GusherLayer from '@/components/GusherLayer'
import StampLayer from '@/components/StampLayer'
import SpudLayer from '@/components/SpudLayer'
import EggBoundary from '@/components/EggBoundary'
import SunsetLoader from '@/components/SunsetLoader'
import CommandPalette from '@/components/CommandPalette'

export default function AppShell() {
  return (
    <div className="flex h-screen print:block print:h-auto" style={{ backgroundColor: 'var(--app-bg)' }}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#1a3f7a] focus:shadow-lg"
      >
        Skip to main content
      </a>
      <EggBoundary>
        <GusherLayer />
        <StampLayer />
        <SpudLayer />
        <SunsetLoader />
      </EggBoundary>
      <CommandPalette />
      <div className="contents print:hidden"><Sidebar /><SecondarySidebar /></div>
      <div className="flex flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <TopbarProvider>
          <div className="contents print:hidden"><Topbar /></div>
          <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-6 outline-none print:overflow-visible print:p-0">
            <Suspense fallback={<p className="p-6 text-sm text-muted-foreground"><RigLoading /></p>}>
              <Outlet />
            </Suspense>
          </main>
        </TopbarProvider>
      </div>
    </div>
  )
}
