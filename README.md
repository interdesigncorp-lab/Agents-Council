# Multiagent Council for Antigravity (v1.0)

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

Prerequisites:
- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- `npm` (comes with Node.js)

1. **Clone the repository**
   ```bash
   git clone https://github.com/Interdesigncorp-lab/Antigraviti-multiangent.git
   cd Antigraviti-multiangent
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Available Scripts**
   The project uses platform-agnostic `npm` scripts that run smoothly on Windows, Mac, and Linux:

   - **Start Development Mode:**
     Runs both the React renderer (Vite) and the Electron main process concurrently.
     ```bash
     npm run dev
     ```
   - **Build for Production:**
     Compiles both the main process TypeScript and Vite renderer frontend into the `dist/` folder.
     ```bash
     npm run build
     ```
   - **Start Production Build:**
     Runs the built application from the `dist/` directory. (Make sure to build first).
     ```bash
     npm start
     ```
   - **Typecheck:**
     Validates TypeScript typings across the entire project without emitting files.
     ```bash
     npm run typecheck
     ```
   - **Run Tests:**
     Executes the internal orchestration engine tests.
     ```bash
     npm run test
     ```

## Open Source & Community

**Version 1.0** of the Antigravity Multiagent Council is officially open-source! We strongly encourage developers to fork the repository, build new features, integrate more agent roles, and contribute back. This is a foundational release, and you are welcome to experiment and extend its capabilities.

## Disclaimer & Liability

**No Liability:** This software is provided "as is", without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose, and non-infringement. In no event shall the authors, Interdesigncorp-lab, or copyright holders be liable for any claim, damages, or other liability, whether in an action of contract, tort or otherwise, arising from, out of or in connection with the software or the use or other dealings in the software. Please exercise caution when executing autonomous AI-driven code.

## License

Open Source under the MIT License. Developed for the Interdesigncorp-lab ecosystem.
