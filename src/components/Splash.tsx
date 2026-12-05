import logo from '../assets/logo.svg'

export function Logo({ size = 96 }: { size?: number }) {
  return <img src={logo} alt="VENOM 3.0" width={size} height={size} className="animate-pulse-glow rounded-[22%]" />
}

export function Splash({ onDone }: { onDone: () => void }) {
  return (
    <div onClick={onDone} className="fixed inset-0 z-[80] bg-void grid place-items-center cursor-pointer">
      <div className="text-center animate-pop">
        <div className="flex justify-center"><Logo size={140} /></div>
        <div className="display text-5xl mt-6 text-white text-glow ltr">VENOM <span className="text-neon">3.0</span></div>
        <div className="display text-sm mt-4 tracking-[.4em] text-silver ltr">THE EVOLUTION HAS BEGUN.</div>
        <div className="text-[10px] mt-10 tracking-[.5em] text-mute ltr">BUILT TO EVOLVE</div>
      </div>
    </div>
  )
}
