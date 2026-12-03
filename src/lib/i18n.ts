import type { AgentId, Language } from '../types/agent.ts';

export interface AgentDefinition {
  id: AgentId;
  nameBn: string;
  nameEn: string;
  roleBn: string;
  roleEn: string;
  descriptionBn: string;
  descriptionEn: string;
  tools: string[];
  samplePromptBn: string;
  samplePromptEn: string;
}

export const AGENT_DEFINITIONS: AgentDefinition[] = [
  {
    id: 'orchestrator',
    nameBn: 'মূল এজেন্ট (অর্কেস্ট্রেটর)',
    nameEn: 'Main Agent (Orchestrator)',
    roleBn: 'পরিকল্পনা ও সমন্বয়',
    roleEn: 'Goal Planning & Routing',
    descriptionBn:
      'আপনার উদ্দেশ্য বুঝে কাজকে ছোট ধাপে ভাগ করে, সঠিক বিশেষায়িত এজেন্ট ও টুল নির্বাচন করে এবং ফলাফল যাচাই করে।',
    descriptionEn:
      'Understands your goal, decomposes complex requests into verifiable steps, selects tools, and verifies completion.',
    tools: ['Task Planner', 'Approval Gate', 'Gemini 4', 'Verification'],
    samplePromptBn:
      'বাংলাদেশে একটি সোলার মনিটরিং অ্যান্ড্রয়েড অ্যাপ তৈরির ধাপে ধাপে আর্কিটেকচার পরিকল্পনা দিন।',
    samplePromptEn:
      'Create a step-by-step architecture plan for an offline-first Android inventory app.',
  },
  {
    id: 'research',
    nameBn: 'রিসার্চ এজেন্ট',
    nameEn: 'Research Agent',
    roleBn: 'গভীর বিশ্লেষণ ও সোর্স যাচাই',
    roleEn: 'Multi-Source Synthesis',
    descriptionBn:
      'লাইভ ওয়েব গ্রাউন্ডিং এবং প্রদত্ত লিংক থেকে তথ্য সংগ্রহ করে তুলনামূলক গবেষণা ও রেফারেন্সসহ সারাংশ তৈরি করে।',
    descriptionEn:
      'Synthesizes verified web sources and URL context into structured, cited research briefs.',
    tools: ['Google Search', 'URL Context', 'Citation Extractor'],
    samplePromptBn:
      '২০২৬ সালে মোবাইল এজ এআই ও অ্যান্ড্রয়েড অন-ডিভাইস মডেলের বর্তমান অবস্থা বিশ্লেষণ করুন।',
    samplePromptEn:
      'Analyze the current state of on-device mobile AI frameworks for Android in 2026.',
  },
  {
    id: 'web_search',
    nameBn: 'ওয়েব সার্চ এজেন্ট',
    nameEn: 'Web Search Agent',
    roleBn: 'লাইভ ওয়েব অনুসন্ধান',
    roleEn: 'Live Web Grounding',
    descriptionBn:
      'সাম্প্রতিক তথ্য, ডকুমেন্টেশন, সংবাদ ও বাংলাদেশ-কেন্দ্রিক আপডেট সরাসরি গুগল সার্চ গ্রাউন্ডিং দিয়ে খুঁজে আনে।',
    descriptionEn:
      'Retrieves up-to-date facts, documentation, and regional information using live Google Search grounding.',
    tools: ['Google Search Grounding', 'Source Links'],
    samplePromptBn:
      'বাংলাদেশ ব্যাংকের সর্বশেষ ডিজিটাল পেমেন্ট ও ইউপিআই-সদৃশ ইন্টারঅপারেবিলিটি নীতিমালা কী?',
    samplePromptEn:
      'Find the latest Android Jetpack Compose stable release highlights and migration notes.',
  },
  {
    id: 'coding',
    nameBn: 'কোডিং এজেন্ট',
    nameEn: 'Coding Agent',
    roleBn: 'প্রোডাকশন কোড নির্মাণ',
    roleEn: 'Software Engineering',
    descriptionBn:
      'মডুলার, নিরাপদ ও টাইপ-সেইফ টাইপস্ক্রিপ্ট, পাইথন, কোটলিন বা ওয়েব কোড লিখে দেয় এবং এজ-কেস যাচাই করে।',
    descriptionEn:
      'Generates modular, type-safe TypeScript, Python, Kotlin, and full-stack code with edge-case protection.',
    tools: ['Code Generator', 'Syntax Blocks', 'Gemini Reasoning'],
    samplePromptBn:
      'TypeScript ও Express-এ রেট-লিমিটেড ফাইল আপলোড ভ্যালিডেশন মিডলওয়্যার লিখে দিন।',
    samplePromptEn:
      'Write a rate-limited, strict-MIME file upload validator middleware in TypeScript and Express.',
  },
  {
    id: 'code_review',
    nameBn: 'কোড রিভিউ এজেন্ট',
    nameEn: 'Code Review Agent',
    roleBn: 'সিকিউরিটি ও বাগ অডিট',
    roleEn: 'Security & Quality Audit',
    descriptionBn:
      'কোডের সিকিউরিটি দুর্বলতা, ইনজেকশন ঝুঁকি, মেমোরি লিক ও লজিক্যাল ত্রুটি চিহ্নিত করে গুরুত্ব অনুযায়ী সমাধান দেয়।',
    descriptionEn:
      'Audits code for security flaws, race conditions, validation gaps, and performance bottlenecks by severity.',
    tools: ['Security Scanner', 'Severity Rubric', 'Patch Advisor'],
    samplePromptBn:
      'নিচের অথেনটিকেশন মিডলওয়্যারটির সিকিউরিটি ও টোকেন হ্যান্ডলিং রিভিউ করুন।',
    samplePromptEn:
      'Review a Node.js JWT authentication middleware for security vulnerabilities and race conditions.',
  },
  {
    id: 'android_dev',
    nameBn: 'অ্যান্ড্রয়েড ডেভ এজেন্ট',
    nameEn: 'Android Dev Agent',
    roleBn: 'কোটলিন, কম্পোজ ও APK',
    roleEn: 'Kotlin, Compose & APK',
    descriptionBn:
      'Kotlin, Jetpack Compose, Gradle, Android Permissions, TWA/Capacitor APK বিল্ড ও প্রোডাকশন নিরাপত্তা নিয়ে কাজ করে।',
    descriptionEn:
      'Assists with Kotlin, Jetpack Compose, Gradle, runtime permissions, and Capacitor/TWA APK packaging.',
    tools: ['Android SDK Advisor', 'Manifest Audit', 'APK Packaging'],
    samplePromptBn:
      'অ্যান্ড্রয়েডে মাইক্রোফোন পারমিশন হ্যান্ডলিং ও অফলাইন ক্যাশিংসহ WebView/TWA সেটআপ গাইড দিন।',
    samplePromptEn:
      'Design runtime microphone permission handling and offline caching for an Android Kotlin + WebView wrapper.',
  },
  {
    id: 'termux',
    nameBn: 'Termux / Linux অ্যাসিস্ট্যান্ট',
    nameEn: 'Termux / Linux Assistant',
    roleBn: 'সুরক্ষিত লিনাক্স ব্রিজ',
    roleEn: 'Allowlisted Linux Bridge',
    descriptionBn:
      'Termux ছাড়াও লিনাক্স গাইড দেয় এবং ঐচ্ছিক অনুমোদিত Termux ব্রিজ যুক্ত থাকলে অনুমোদন সাপেক্ষে নিরাপদ কমান্ড চালায়।',
    descriptionEn:
      'Provides Linux/Termux guidance and executes strictly allowlisted read-only diagnostics when the optional bridge is connected.',
    tools: ['Strict Allowlist', 'Approval Gate', 'Termux Bridge'],
    samplePromptBn:
      'Termux-এ Node.js এবং Git ইনস্টল ও সিস্টেম তথ্য যাচাই করার নিরাপদ ধাপগুলো বলুন।',
    samplePromptEn:
      'Check system diagnostics with uname -a or explain safe Node.js setup in Termux.',
  },
  {
    id: 'file_analysis',
    nameBn: 'ফাইল অ্যানালাইসিস এজেন্ট',
    nameEn: 'File Analysis Agent',
    roleBn: 'ডকুমেন্ট, কোড ও ছবি বিশ্লেষণ',
    roleEn: 'Document & Media Inspector',
    descriptionBn:
      'আপলোড করা টেক্সট, JSON, CSV, কোড, PDF বা ছবি থেকে প্রকৃত তথ্য বিশ্লেষণ করে সারাংশ ও ত্রুটি বের করে।',
    descriptionEn:
      'Inspects uploaded code, logs, JSON, CSV, PDFs, or images and extracts verified insights strictly from file contents.',
    tools: ['Multimodal Reader', 'Log Parser', 'Schema Inspector'],
    samplePromptBn:
      'সংযুক্ত ফাইলটি বিশ্লেষণ করে মূল তথ্য, সম্ভাব্য সমস্যা ও করণীয় তালিকা তৈরি করুন।',
    samplePromptEn:
      'Analyze the attached file, summarize key findings, and highlight any structural or security issues.',
  },
  {
    id: 'report_writing',
    nameBn: 'রিপোর্ট রাইটিং এজেন্ট',
    nameEn: 'Report Writing Agent',
    roleBn: 'এক্সিকিউটিভ রিপোর্ট তৈরি',
    roleEn: 'Structured Report Builder',
    descriptionBn:
      'বাংলা বা ইংরেজিতে পেশাদার এক্সিকিউটিভ রিপোর্ট, অ্যাকশন প্ল্যান ও ডাউনলোডযোগ্য Markdown ডকুমেন্ট তৈরি করে।',
    descriptionEn:
      'Produces executive-ready reports with summary, findings, and recommendations ready for Markdown export.',
    tools: ['Markdown Formatter', 'Report Exporter', 'Bilingual Prose'],
    samplePromptBn:
      'একটি ক্ষুদ্র ব্যবসার ডিজিটাল ইনভেন্টরি অটোমেশন নিয়ে পেশাদার প্রজেক্ট রিপোর্ট তৈরি করুন।',
    samplePromptEn:
      'Write an executive technical readiness report for migrating a web app to an installable Android PWA.',
  },
  {
    id: 'security_audit',
    nameBn: 'সাইবারসিকিউরিটি ও রেকন এজেন্ট',
    nameEn: 'Cybersecurity & Recon Agent',
    roleBn: 'অনুমোদিত নিরাপত্তা অডিট',
    roleEn: 'Authorized Security & Recon',
    descriptionBn:
      'অনুমোদিত ডোমেইনের DNS/TLS/পোর্ট/হেডার যাচাই, সোর্স কোড সিকিউরিটি অডিট এবং প্রতিরক্ষামূলক রিপোর্ট তৈরি করে।',
    descriptionEn:
      'Performs authorized DNS/TLS/port/header inspection, static code security auditing, and defensive remediation reporting.',
    tools: ['Authorized Recon', 'TLS & Headers', 'Code Security Audit'],
    samplePromptBn:
      'একটি Node.js Express অ্যাপের SSRF, ইনজেকশন এবং সিকিউরিটি হেডার হার্ডেনিং চেকলিস্ট ও সমাধান দিন।',
    samplePromptEn:
      'Provide a defensive hardening checklist for SSRF, TLS, and HTTP security headers on a Node.js API.',
  },
];

export const UI_TEXT: Record<
  Language,
  {
    brand: string;
    navChat: string;
    navTasks: string;
    navAgents: string;
    navTools: string;
    navSettings: string;
    newChat: string;
    historyTitle: string;
    noHistory: string;
    activityTitle: string;
    noActivity: string;
    composerPlaceholder: string;
    send: string;
    stop: string;
    attachFile: string;
    voiceInput: string;
    listening: string;
    recording: string;
    speak: string;
    stopSpeaking: string;
    retry: string;
    approve: string;
    reject: string;
    approvalRequired: string;
    sourcesTitle: string;
    exportReport: string;
    copy: string;
    copied: string;
    signInGoogle: string;
    signOut: string;
    localMode: string;
    cloudSynced: string;
    offlineBanner: string;
    backOnline: string;
    geminiMissingWarning: string;
    emptyWelcomeTitle: string;
    emptyWelcomeBody: string;
    tasksEmpty: string;
    allFilter: string;
    runningFilter: string;
    completedFilter: string;
    failedFilter: string;
    startWithAgent: string;
    connected: string;
    notConfigured: string;
    disconnected: string;
    foregroundNotice: string;
  }
> = {
  bn: {
    brand: 'RAFIYA AI',
    navChat: 'ওয়ার্কস্পেস',
    navTasks: 'টাস্ক প্ল্যান',
    navAgents: 'এজেন্টসমূহ',
    navTools: 'নিরাপত্তা ও টুলস',
    navSettings: 'সেটিংস ও ডকস',
    newChat: 'নতুন চ্যাট',
    historyTitle: 'কথোপকথনের ইতিহাস',
    noHistory: 'এখনো কোনো কথোপকথন সংরক্ষিত নেই।',
    activityTitle: 'এজেন্ট অ্যাক্টিভিটি',
    noActivity: 'কোনো চলমান কাজ নেই। নতুন প্রশ্ন করলে এখানে ধাপগুলো দেখা যাবে।',
    composerPlaceholder: 'রাফিয়া এআই-কে আপনার কাজ বা প্রশ্ন লিখুন (বাংলা বা English)...',
    send: 'পাঠান',
    stop: 'থামান',
    attachFile: 'ফাইল যুক্ত করুন',
    voiceInput: 'ভয়েস ইনপুট',
    listening: 'শুনছি...',
    recording: 'রেকর্ড হচ্ছে...',
    speak: 'শুনুন',
    stopSpeaking: 'থামান',
    retry: 'আবার চেষ্টা করুন',
    approve: 'অনুমোদন দিন',
    reject: 'বাতিল করুন',
    approvalRequired: 'অনুমোদন প্রয়োজন',
    sourcesTitle: 'যাচাইকৃত ওয়েব সোর্স',
    exportReport: 'রিপোর্ট ডাউনলোড',
    copy: 'কপি',
    copied: 'কপি হয়েছে',
    signInGoogle: 'Google সাইন-ইন',
    signOut: 'সাইন-আউট',
    localMode: 'লোকাল ডিভাইস মোড',
    cloudSynced: 'ক্লাউড সিঙ্ক সক্রিয়',
    offlineBanner: 'অফলাইন মোড — পূর্বের সংরক্ষিত ইতিহাস ও সেটিংস দেখা যাচ্ছে।',
    backOnline: 'ইন্টারনেট সংযোগ ফিরে এসেছে।',
    geminiMissingWarning:
      'সার্ভারে GEMINI_API_KEY সেট করা নেই। Settings > Secrets প্যানেল থেকে কী যোগ করলে AI উত্তর চালু হবে।',
    emptyWelcomeTitle: 'স্বাগতম, আমি RAFIYA AI',
    emptyWelcomeBody:
      'আমি আপনার স্বয়ংক্রিয় ব্যক্তিগত এআই এজেন্ট। জটিল কাজকে ছোট ধাপে ভাগ করা, লাইভ ওয়েব রিসার্চ, কোডিং, অ্যান্ড্রয়েড ডেভেলপমেন্ট, ফাইল বিশ্লেষণ এবং বাংলা ভয়েস সহায়তায় আমি প্রস্তুত।',
    tasksEmpty: 'এখনো কোনো টাস্ক প্ল্যান তৈরি হয়নি। চ্যাটে কোনো কাজ দিলে এখানে অগ্রগতি দেখা যাবে।',
    allFilter: 'সবগুলো',
    runningFilter: 'চলমান',
    completedFilter: 'সম্পন্ন',
    failedFilter: 'ব্যর্থ/বাতিল',
    startWithAgent: 'এই এজেন্ট দিয়ে শুরু করুন',
    connected: 'সংযুক্ত',
    notConfigured: 'কনফিগার করা হয়নি (ঐচ্ছিক)',
    disconnected: 'বিচ্ছিন্ন',
    foregroundNotice:
      'নিরাপত্তা ও নির্ভুলতার জন্য এজেন্ট কাজগুলো সক্রিয় সেশনে (ফোরগ্রাউন্ডে) পরিচালিত হয়।',
  },
  en: {
    brand: 'RAFIYA AI',
    navChat: 'Workspace',
    navTasks: 'Tasks',
    navAgents: 'Agents',
    navTools: 'Security & Ops',
    navSettings: 'Settings & Docs',
    newChat: 'New Chat',
    historyTitle: 'Conversation History',
    noHistory: 'No saved conversations yet.',
    activityTitle: 'Agent Activity',
    noActivity: 'No active run. Send a goal to inspect live execution steps.',
    composerPlaceholder: 'Ask RAFIYA AI or assign a multi-step task (Bengali or English)...',
    send: 'Send',
    stop: 'Stop',
    attachFile: 'Attach file',
    voiceInput: 'Voice input',
    listening: 'Listening...',
    recording: 'Recording...',
    speak: 'Speak',
    stopSpeaking: 'Stop Audio',
    retry: 'Retry',
    approve: 'Approve',
    reject: 'Decline',
    approvalRequired: 'Approval Required',
    sourcesTitle: 'Verified Web Sources',
    exportReport: 'Export Report',
    copy: 'Copy',
    copied: 'Copied',
    signInGoogle: 'Google Sign-In',
    signOut: 'Sign Out',
    localMode: 'Local Storage Mode',
    cloudSynced: 'Cloud Synced',
    offlineBanner: 'Offline Mode — Showing cached history and settings. AI queries require connectivity.',
    backOnline: 'Connection restored.',
    geminiMissingWarning:
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI responses.',
    emptyWelcomeTitle: 'Welcome to RAFIYA AI',
    emptyWelcomeBody:
      'Your autonomous personal AI agent for Bangladeshi Bengali and English. Plan multi-step tasks, verify live web sources, write & audit code, build Android apps, analyze files, and connect optional Termux diagnostics.',
    tasksEmpty: 'No task plans recorded yet. Start a task in the Workspace to track progress here.',
    allFilter: 'All',
    runningFilter: 'Active',
    completedFilter: 'Completed',
    failedFilter: 'Failed / Cancelled',
    startWithAgent: 'Launch Agent',
    connected: 'Connected',
    notConfigured: 'Not Configured (Optional)',
    disconnected: 'Disconnected',
    foregroundNotice:
      'Tasks execute transparently in the active foreground session with step-by-step verification.',
  },
};
