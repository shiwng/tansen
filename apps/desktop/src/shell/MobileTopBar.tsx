import { Menu } from 'lucide-react';
import { SidebarTrigger } from 'glisse';
import { AppGlass } from '@/glass/AppGlass';
import { LogoMark } from '@/components/icons/LogoMark';

/** The <484px top bar: drawer toggle, wordmark. (Upstream's, minus the extension chip.) */
export function MobileTopBar() {
  return (
    <header className="absolute inset-x-0 top-0 z-(--z-web-chrome) flex h-(--mobile-top-bar-height) items-center gap-1 glass-material max-md:px-2 max-sm:flex sm:hidden" data-glass-host>
      <AppGlass swell={false} />
      <SidebarTrigger className="grid size-9 place-items-center rounded-nav text-primary hover:bg-quinary" aria-label="Open menu">
        <Menu size={20} />
      </SidebarTrigger>
      <span className="flex items-center gap-2">
        <LogoMark size={18} className="text-primary" />
        <span className="type-[700_16px/20px]">Tansen</span>
      </span>
    </header>
  );
}
