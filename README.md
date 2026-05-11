# Antigravity Multiagent Council

Antigravity Multiagent Council is an advanced, autonomous orchestration system built on Electron and React. It acts as a specialized AI council that evaluates, reviews, and iteratively refines tasks executed by the core Antigravity AI system. By utilizing multiple LLM-powered agents with distinct roles, the system ensures that AI-generated code meets the highest standards before it is accepted.

![Dashboard](src/screenshots/image.png)

## Overview

The core philosophy behind the Agents Council is **iterative, multi-perspective review**. Rather than accepting the first output from an AI coding assistant, this tool establishes a "board of directors" (the Agents) that critiques the output based on specialized criteria.

For example, a **CTO Critic** might look for technical debt, a **Security Expert** might look for vulnerabilities, and a **Systems Thinker** might evaluate architectural scalability.

![Agent Configuration](src/screenshots/image2.png)

## Key Features

- **Autonomous Multi-Agent Loop:** Once a task is submitted, the Council takes over. It sends the raw markdown task to Antigravity, waits for the response, and then runs the output through the active agents.
- **Sequential Contextual Feedback:** Agents do not evaluate in isolation. They review Antigravity's output sequentially, with subsequent agents having access to the feedback provided by earlier agents. This ensures a cohesive "discussion" rather than redundant comments.
- **Project Manager Consolidation:** After all agents have provided their `🔴 CONCERN`, `🟡 QUESTION`, or `🟢 NO CONCERN` verdicts, the Project Manager synthesizes the feedback into a single, unified directive to send back to Antigravity for the next iteration.
- **Customizable Expert Roles:** Easily create and configure custom agents with specific system prompts and designated LLM providers.
- **Quick Prompts:** One-click operations (e.g., Security Audit, Architecture Review, UX Critique) that bypass chat boilerplate and execute targeted reviews instantly.
- **Multi-Provider LLM Support:** Full support for Anthropic (Claude) and OpenAI-compatible endpoints, allowing you to route different agents to different specialized models.
- **Localization:** Native support for both English and Hungarian user interfaces.

![Task Automation](src/screenshots/image3.png)

## The Workflow

1. **Task Definition:** The user defines a task using a clean Markdown document, optionally specifying Acceptance Criteria and a Definition of Done.
2. **First Pass:** The raw task is sent to Antigravity without unnecessary boilerplate.
3. **Agent Review:** Antigravity's completion is intercepted. Each enabled agent reads the response and the previous agent feedback, then outputs a structured evaluation using a designated LLM.
4. **Consensus:** 
   - If all agents return `🟢 NO CONCERN`, the task is automatically marked as **Done**.
   - If any agent returns `🔴 CONCERN` or `🟡 QUESTION`, the Project Manager compiles the concerns and sends a follow-up directive to Antigravity.
5. **Iteration:** The loop continues autonomously until a consensus is reached or the maximum round limit is hit.

## Development

This application is built using:
- **Electron** for the desktop shell.
- **React** & **TypeScript** for the user interface.
- **Vite** for fast, modern frontend tooling.

### Getting Started

1. Clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development environment:
   ```bash
   npm run dev
   ```

### Running Tests
The project includes a robust testing suite for the orchestration engine:
```bash
npm run test
```

## License

Open Source under the MIT License. Developed for the Interdesigncorp-lab ecosystem.
