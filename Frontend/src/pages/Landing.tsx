import { Hero } from '../components/landing/Hero';
import { Navbar } from '../components/landing/Navbar';
import { BentoFeatures, ClosingCta, Faq, Footer, PipelineTabs, SubjectStrip, TemplatesShowcase } from '../components/landing/Sections';

export default function Landing() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <main>
        <Hero />
        <SubjectStrip />
        <BentoFeatures />
        <PipelineTabs />
        <TemplatesShowcase />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
    </div>
  );
}
