
import { signal, computed, batch, Signal } from "./signals.ts";

type ValidationFn<T> = (values: T) => Record<keyof T, string | null>;

export function createForm<T extends Record<string, any>>(config: { initialValues: T, validate?: ValidationFn<T> }) {
    const fields: Record<keyof T, Signal<any>> = {} as any;
    const errors: Record<keyof T, Signal<string | null>> = {} as any;

    // Initialize signals
    for (const [key, val] of Object.entries(config.initialValues)) {
        fields[key as keyof T] = signal(`form.${key}`, val);
        errors[key as keyof T] = signal(`form.error.${key}`, null);
    }

    // Computed isValid
    const isValid = computed("form.isValid", () => {
        for (const key of Object.keys(errors)) {
            if (errors[key as keyof T].get()) return false;
        }
        return true;
    });

    const validate = () => {
        if (config.validate) {
            const values: any = {};
            for (const key of Object.keys(fields)) {
                values[key] = fields[key as keyof T].get();
            }
            const errs = config.validate(values);
            batch(() => {
                for (const [key, err] of Object.entries(errs)) {
                    errors[key as keyof T].set(err);
                }
            });
            return Object.values(errs).every(e => e === null);
        }
        return true;
    };

    return { fields, errors, isValid, validate };
}
