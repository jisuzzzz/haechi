# Deliver the prepared task

Use this when connecting a host adapter or when the host cannot consume saved task artifacts directly. A packet file or a path in a chat message is not proof of delivery.

## Host adapter

Read the saved packet and call `renderPacket(pluginRoot, packet)` from `tools/delegate-task.mjs` immediately before dispatch. It rejects changed sources or tampered packets. Pass the returned full string directly to the host's worker invocation; do not substitute the compact coordinator receipt or trust an independently edited `message.txt`. Keep task artifacts outside worker ownership. The adapter should return a provider-issued execution reference to the main, not echo all instructions.

Use the repository-required agent when specified and deliver the complete rendered task with its role and permissions intact. Otherwise use the registered `worker` definition if available, or pass a generic agent the complete body from `agents/worker.md` (Claude) or the `developer_instructions` body from `agents/worker.toml` (Codex), plus the rendered task. Do not add the generic worker definition over a repository agent's own definition. Generated files do not register a Codex agent. Resolve the paths against the actual installed plugin root, not an assumed source checkout.

Use supported host controls for required tool and permission restrictions. The packet's scope is an instruction, not a sandbox. Preserve session/host model and effort defaults unless the user or task explicitly requires an override. Record actual settings when evaluating. The CLI does not provide a native dispatcher, grant permission or authenticate the host.

## String-only host fallback

If the host's dispatch tool requires the main model to supply the message string, do not copy the rendered message through the main context. Keep the task directory from `assemble` outside worker ownership and leave its `message.txt` unchanged. Send the worker definition when needed, plus this message with the absolute path filled in:

    Your complete task is in <absolute path to message.txt>. Read the whole file with your file-reading tool before doing anything else and follow it as your task. Its closing "End of packet" line names the packet identifier; begin your report with that identifier.

Check that the report begins with the `packetSha256` from the assemble receipt. A missing or different identifier means the task was not delivered: dispatch again or report the gap. A matching identifier shows the worker reached the end of the file, not that it followed the instructions. If the worker cannot read that path, send the entire rendered message instead and say that delivery went through the main context.

If required guidance cannot be delivered or required permissions cannot be enforced, report that capability gap before dependent work. Preparation, accepted/queued, started and completed are distinct states. Return execution evidence through the existing return protocol; do not infer success from any of these transport states.
