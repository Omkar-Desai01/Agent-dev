import { Sandbox } from "e2b";

let _sandbox: Sandbox | null = null;

/**
 * Provision (or reuse) an E2B Firecracker sandbox.
 * The sandbox is a lightweight microVM with a full Linux userland.
 */
export async function getSandbox(): Promise<Sandbox> {
    if (_sandbox) return _sandbox;
    console.log("[sandbox] Provisioning E2B Firecracker microVM…");
    _sandbox = await Sandbox.create();
    console.log("[sandbox] Sandbox ready ✓");
    return _sandbox;
}

/**
 * Tear down the active sandbox, releasing cloud resources.
 */
export async function destroySandbox(): Promise<void> {
    if (_sandbox) {
        console.log("[sandbox] Destroying sandbox…");
        await _sandbox.kill();
        _sandbox = null;
        console.log("[sandbox] Sandbox destroyed ✓");
    }
}
